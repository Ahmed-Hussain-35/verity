import Interview from "../models/Interview.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import { OAuth2Client } from "google-auth-library";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { fileToText, detectResumeMime } from "../services/resume.js";
import { isEmailConfigured, sendEmail } from "../services/email.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const resetLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: "Too many password reset requests. Please try again in 15 minutes.",
});
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: "Too many authentication attempts. Please try again later.",
});
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sign = (u) =>
  jwt.sign({ id: u._id, role: u.role, name: u.name }, process.env.JWT_SECRET, { expiresIn: "7d" });

const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  hasPassword: Boolean(u.password),
  hasGoogle: Boolean(u.googleId),
  profile: {
    headline: u.profile?.headline || "",
    bio: u.profile?.bio || "",
    location: u.profile?.location || "",
    phone: u.profile?.phone || "",
    company: u.profile?.company || "",
    education: u.profile?.education || "",
    experienceYears: u.profile?.experienceYears ?? "",
    skills: u.profile?.skills || [],
    links: {
      github: u.profile?.links?.github || "",
      linkedin: u.profile?.links?.linkedin || "",
      portfolio: u.profile?.links?.portfolio || "",
    },
    savedResumeName: u.profile?.savedResume?.name || "",
    savedResumeUpdatedAt: u.profile?.savedResume?.updatedAt || null,
  },
});

router.post("/register", authLimit, async (req, res) => {
  try {
    const rawName = req.body?.name;
    const rawEmail = req.body?.email;
    const rawPassword = req.body?.password;
    const role = req.body?.role;
    if (typeof rawName !== "string" || typeof rawEmail !== "string" || typeof rawPassword !== "string") {
      return res.status(400).json({ error: "Name, email, and password are required" });
    }
    const name = rawName.trim();
    const email = rawEmail.trim().toLowerCase();
    if (name.length < 2) return res.status(400).json({ error: "Name must be at least 2 characters" });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address" });
    if (rawPassword.length < 6 || rawPassword.length > 128) {
      return res.status(400).json({ error: "Password must be 6 to 128 characters" });
    }
    if (await User.findOne({ email })) return res.status(409).json({ error: "Email already used" });
    const user = await User.create({
      name,
      email,
      password: await bcrypt.hash(rawPassword, 10),
      role: role === "recruiter" ? "recruiter" : "candidate",
    });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/login", authLimit, async (req, res) => {
  try {
    const rawEmail = req.body?.email;
    const rawPassword = req.body?.password;
    if (typeof rawEmail !== "string" || typeof rawPassword !== "string") {
      return res.status(400).json({ error: "Email and password are required" });
    }
    const email = rawEmail.trim().toLowerCase();
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: "Wrong email or password" });
    if (!user.password)
      return res.status(400).json({ error: "This account uses Google sign-in" });
    if (!(await bcrypt.compare(rawPassword, user.password)))
      return res.status(401).json({ error: "Wrong email or password" });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/google", authLimit, async (req, res) => {
  try {
    const { credential, role } = req.body;
    if (typeof credential !== "string" || !credential)
      return res.status(400).json({ error: "Missing Google credential" });

    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const p = ticket.getPayload();
    if (!p?.email || !p.email_verified)
      return res.status(401).json({ error: "Google email not verified" });

    const normalizedEmail = String(p.email).trim().toLowerCase();
    let user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      user = await User.create({
        name: p.name || normalizedEmail.split("@")[0],
        email: normalizedEmail,
        googleId: p.sub,
        role: role === "recruiter" ? "recruiter" : "candidate",
      });
    } else if (!user.googleId) {
      return res.status(409).json({
        error: "An account with this email already exists. Sign in with your password or reset it via Forgot password.",
      });
    }
    res.json({ token: sign(user), user: publicUser(user) });
  } catch {
    res.status(401).json({ error: "Google sign-in failed" });
  }
});

router.post("/forgot-password", resetLimit, async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Enter your account email" });

    if (!isEmailConfigured()) {
      return res.status(503).json({
        error: "Password reset email is not configured on this server yet.",
      });
    }

    const user = await User.findOne({ email });
    if (user) {
      const rawToken = crypto.randomBytes(24).toString("hex");
      user.resetTokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      user.resetExpires = new Date(Date.now() + 15 * 60 * 1000);
      await user.save();

      const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
      const link = `${base}/reset-password?token=${rawToken}`;
      await sendEmail({
        to: user.email,
        subject: "Reset your Verity password",
        text: `Hi ${user.name},\n\nUse this link within 15 minutes to reset your Verity password:\n${link}\n\nIf you did not request this, ignore this email.`,
      });
    }

    res.json({ message: "If an account exists for that email, a reset link has been sent." });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/reset-password", resetLimit, async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: "Valid reset token and password (min 6 chars) required" });
    }

    const hash = crypto.createHash("sha256").update(String(token)).digest("hex");
    const user = await User.findOne({
      resetTokenHash: hash,
      resetExpires: { $gt: new Date() },
    }).select("+resetTokenHash +resetExpires");

    if (!user) return res.status(400).json({ error: "Reset link is invalid or expired" });

    user.password = await bcrypt.hash(String(newPassword), 10);
    user.resetTokenHash = undefined;
    user.resetExpires = undefined;
    await user.save();

    res.json({ reset: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user: publicUser(user) });
});

router.patch("/me", requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const b = req.body || {};
    if (b.name !== undefined) {
      const n = String(b.name).trim();
      if (n.length < 2) return res.status(400).json({ error: "Name must be at least 2 characters" });
      user.name = n.slice(0, 80);
    }

    const p = b.profile || b;
    if (!user.profile) user.profile = {};
    if (p.headline !== undefined) user.profile.headline = String(p.headline).trim().slice(0, 120);
    if (p.bio !== undefined) user.profile.bio = String(p.bio).trim().slice(0, 1000);
    if (p.location !== undefined) user.profile.location = String(p.location).trim().slice(0, 100);
    if (p.phone !== undefined) user.profile.phone = String(p.phone).trim().slice(0, 30);
    if (p.company !== undefined) user.profile.company = String(p.company).trim().slice(0, 100);
    if (p.education !== undefined) user.profile.education = String(p.education).trim().slice(0, 160);
    if (p.experienceYears !== undefined) {
      if (p.experienceYears === "" || p.experienceYears === null) {
        user.profile.experienceYears = undefined;
      } else {
        const yr = Number(p.experienceYears);
        if (!Number.isNaN(yr)) user.profile.experienceYears = Math.min(50, Math.max(0, yr));
      }
    }
    if (p.skills !== undefined) {
      const arr = Array.isArray(p.skills) ? p.skills : String(p.skills).split(",");
      user.profile.skills = arr.map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
    }
    if (p.links) {
      if (!user.profile.links) user.profile.links = {};
      if (p.links.github !== undefined) user.profile.links.github = String(p.links.github).trim().slice(0, 200);
      if (p.links.linkedin !== undefined) user.profile.links.linkedin = String(p.links.linkedin).trim().slice(0, 200);
      if (p.links.portfolio !== undefined) user.profile.links.portfolio = String(p.links.portfolio).trim().slice(0, 200);
    }

    await user.save();
    res.json({ user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/me/password", requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 6)
      return res.status(400).json({ error: "New password must be at least 6 characters" });

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    if (user.password) {
      if (!currentPassword || !(await bcrypt.compare(currentPassword, user.password)))
        return res.status(401).json({ error: "Current password is incorrect" });
    }

    user.password = await bcrypt.hash(String(newPassword), 10);
    await user.save();
    res.json({ updated: true, hasPassword: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/me/resume", requireAuth, upload.single("resume"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Attach a PDF or Word (.docx) file" });
    const detectedMime = detectResumeMime(req.file.buffer);
    if (!detectedMime) return res.status(400).json({ error: "Please upload a PDF or Word (.docx) file" });
    await fileToText(req.file.buffer);
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    if (!user.profile) user.profile = {};
    user.profile.savedResume = {
      data: req.file.buffer,
      mime: detectedMime,
      name: req.file.originalname,
      updatedAt: new Date(),
    };
    await user.save();
    res.json({ user: publicUser(user) });
  } catch (e) {
    res.status(e.message?.includes("PDF") || e.message?.includes("Word") ? 400 : 500).json({ error: e.message });
  }
});

router.get("/me/resume", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id).select("+profile.savedResume.data");
  const file = user?.profile?.savedResume;
  if (!file?.data?.length) return res.status(404).json({ error: "No saved resume" });
  const safeName = String(file.name || "resume.pdf").replace(/["\r\n]/g, "_");
  const safeMime = detectResumeMime(file.data) || "application/octet-stream";
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", safeMime);
  res.setHeader(
    "Content-Disposition",
    `${safeMime === "application/pdf" ? "inline" : "attachment"}; filename="${safeName}"`
  );
  res.send(file.data);
});

router.delete("/me/resume", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.profile) user.profile.savedResume = undefined;
  await user.save();
  res.json({ user: publicUser(user) });
});

// delete the account and everything tied to it
router.delete("/me", requireAuth, async (req, res) => {
  try {
    const jobs = await Job.find({ recruiter: req.user.id }).select("_id");
    const jobIds = jobs.map((j) => j._id);
    await Application.deleteMany(
      jobIds.length
        ? { $or: [{ candidate: req.user.id }, { job: { $in: jobIds } }] }
        : { candidate: req.user.id }
    );
    await Interview.deleteMany(
      jobIds.length
        ? { $or: [{ candidate: req.user.id }, { job: { $in: jobIds } }] }
        : { candidate: req.user.id }
    );
    await Job.deleteMany({ recruiter: req.user.id });
    await User.findByIdAndDelete(req.user.id);
    res.json({ deleted: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
