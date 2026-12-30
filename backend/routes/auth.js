import Interview from "../models/Interview.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import crypto from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import multer from "multer";
import { OAuth2Client } from "google-auth-library";
import User from "../models/User.js";
import { getJwtSecret, requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { fileToText, detectResumeMime } from "../services/resume.js";
import { isEmailConfigured, sendEmail } from "../services/email.js";
import {
  auditLog,
  hashPassword,
  needsPasswordUpgrade,
  safeErrorMessage,
  sanitizeFilename,
  verifyPassword,
} from "../utils/security.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const resetLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyFn: (req) => `${req.ip}:${String(req.body?.email || "").trim().toLowerCase().slice(0, 80)}`,
  message: "Too many password reset requests. Please try again in 15 minutes.",
});
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: "Too many authentication attempts. Please try again later.",
});
const meWriteLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: "Too many account updates. Please wait a moment and try again.",
});
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SOCIAL_PREFIX = {
  github: "https://github.com/",
  linkedin: "https://www.linkedin.com/in/",
  leetcode: "https://leetcode.com/u/",
  x: "https://x.com/",
};

function normalizeSocialLink(kind, raw) {
  const s = String(raw || "").trim().slice(0, 200);
  if (!s) return "";
  if (/^(javascript|data|vbscript|file):/i.test(s)) return "";
  let url = s;
  if (!/^https?:\/\//i.test(url)) {
    const clean = url.replace(/^@+/, "").replace(/^\/+/, "");
    if (!clean) return "";
    if (
      (kind === "github" && /^(www\.)?github\.com\//i.test(clean)) ||
      (kind === "linkedin" && /^(www\.)?linkedin\.com\//i.test(clean)) ||
      (kind === "leetcode" && /^(www\.)?leetcode\.com\//i.test(clean)) ||
      (kind === "x" && /^(www\.)?(x|twitter)\.com\//i.test(clean)) ||
      kind === "portfolio"
    ) {
      url = `https://${clean}`;
    } else if (SOCIAL_PREFIX[kind]) {
      url = `${SOCIAL_PREFIX[kind]}${clean}`;
    } else {
      url = `https://${clean}`;
    }
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

const sign = (u) =>
  jwt.sign(
    { id: u._id, role: u.role, name: u.name, tv: u.tokenVersion ?? 0 },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "7d" }
  );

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
      leetcode: u.profile?.links?.leetcode || "",
      x: u.profile?.links?.x || "",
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
      name: name.slice(0, 80),
      email,
      password: await hashPassword(rawPassword),
      role: role === "recruiter" ? "recruiter" : "candidate",
    });
    auditLog("auth.register", { userId: user._id, role: user.role, ip: req.ip });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    console.error("Register error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not create account.") });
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
    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      auditLog("auth.login_failed", { ip: req.ip, detail: "unknown_email" });
      return res.status(401).json({ error: "Wrong email or password" });
    }
    if (!user.password) {
      auditLog("auth.login_failed", { userId: user._id, ip: req.ip, detail: "google_only_account" });
      return res.status(400).json({ error: "This account uses Google sign-in" });
    }
    if (!(await verifyPassword(user.password, rawPassword))) {
      auditLog("auth.login_failed", { userId: user._id, ip: req.ip, detail: "bad_password" });
      return res.status(401).json({ error: "Wrong email or password" });
    }
    if (needsPasswordUpgrade(user.password)) {
      user.password = await hashPassword(rawPassword);
      await user.save();
    }
    auditLog("auth.login", { userId: user._id, role: user.role, ip: req.ip });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    console.error("Login error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not sign in.") });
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
    if (!p?.email || !p.email_verified) {
      auditLog("auth.google_failed", { ip: req.ip, detail: "unverified_email" });
      return res.status(401).json({ error: "Google email not verified" });
    }

    const normalizedEmail = String(p.email).trim().toLowerCase();
    let user = await User.findOne({ email: normalizedEmail }).select("+password");
    if (!user) {
      user = await User.create({
        name: String(p.name || normalizedEmail.split("@")[0]).slice(0, 80),
        email: normalizedEmail,
        googleId: p.sub,
        role: role === "recruiter" ? "recruiter" : "candidate",
      });
    } else if (!user.googleId) {
      auditLog("auth.google_conflict", { userId: user._id, ip: req.ip });
      return res.status(409).json({
        error: "An account with this email already exists. Sign in with your password or reset it via Forgot password.",
      });
    }
    auditLog("auth.google_login", { userId: user._id, role: user.role, ip: req.ip });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch {
    auditLog("auth.google_failed", { ip: req.ip, detail: "token_invalid" });
    res.status(401).json({ error: "Google sign-in failed" });
  }
});

router.post("/logout", requireAuth, async (req, res) => {
  await User.updateOne({ _id: req.user.id }, { $inc: { tokenVersion: 1 } }).catch(() => {});
  auditLog("auth.logout", { userId: req.user.id, role: req.user.role, ip: req.ip });
  res.json({ loggedOut: true });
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

      const base = (process.env.FRONTEND_URL || "http://localhost:5173").split(",")[0].trim().replace(/\/+$/, "");
      const link = `${base}/reset-password?token=${rawToken}`;
      await sendEmail({
        to: user.email,
        subject: "Reset your Verity password",
        text: `Hi ${user.name},\n\nUse this link within 15 minutes to reset your Verity password:\n${link}\n\nIf you did not request this, ignore this email.`,
      });
      auditLog("auth.password_reset_requested", { userId: user._id, ip: req.ip });
    } else {
      auditLog("auth.password_reset_unknown", { ip: req.ip });
    }

    res.json({ message: "If an account exists for that email, a reset link has been sent." });
  } catch (e) {
    console.error("Forgot password error:", e.message);
    res.status(500).json({ error: "Could not process password reset request." });
  }
});

router.post("/reset-password", resetLimit, async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    const pwStr = String(newPassword || "");
    if (!token || pwStr.length < 6 || pwStr.length > 128) {
      return res.status(400).json({ error: "Valid reset token and password (6-128 chars) required" });
    }

    const hash = crypto.createHash("sha256").update(String(token)).digest("hex");
    const user = await User.findOne({
      resetTokenHash: hash,
      resetExpires: { $gt: new Date() },
    }).select("+resetTokenHash +resetExpires");

    if (!user) {
      auditLog("auth.password_reset_invalid", { ip: req.ip });
      return res.status(400).json({ error: "Reset link is invalid or expired" });
    }

    user.password = await hashPassword(pwStr);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.resetTokenHash = undefined;
    user.resetExpires = undefined;
    await user.save();
    auditLog("auth.password_reset_completed", { userId: user._id, ip: req.ip });

    res.json({ reset: true });
  } catch (e) {
    console.error("Reset password error:", e.message);
    res.status(500).json({ error: "Could not reset password." });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id).select("+password");
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user: publicUser(user) });
});

router.patch("/me", requireAuth, meWriteLimit, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("+password");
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
      if (p.links.github !== undefined) user.profile.links.github = normalizeSocialLink("github", p.links.github);
      if (p.links.linkedin !== undefined) user.profile.links.linkedin = normalizeSocialLink("linkedin", p.links.linkedin);
      if (p.links.leetcode !== undefined) user.profile.links.leetcode = normalizeSocialLink("leetcode", p.links.leetcode);
      if (p.links.x !== undefined) user.profile.links.x = normalizeSocialLink("x", p.links.x);
      if (p.links.portfolio !== undefined) user.profile.links.portfolio = normalizeSocialLink("portfolio", p.links.portfolio);
    }

    await user.save();
    res.json({ user: publicUser(user) });
  } catch (e) {
    console.error("Update profile error:", e.message);
    res.status(500).json({ error: "Could not update profile." });
  }
});

router.post("/me/password", requireAuth, meWriteLimit, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const pwStr = String(newPassword || "");
    if (!pwStr || pwStr.length < 6 || pwStr.length > 128)
      return res.status(400).json({ error: "New password must be 6 to 128 characters" });

    const user = await User.findById(req.user.id).select("+password");
    if (!user) return res.status(404).json({ error: "User not found" });

    if (user.password) {
      if (!currentPassword || !(await verifyPassword(user.password, String(currentPassword)))) {
        auditLog("auth.password_change_failed", { userId: user._id, ip: req.ip });
        return res.status(401).json({ error: "Current password is incorrect" });
      }
    }

    user.password = await hashPassword(pwStr);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    auditLog("auth.password_changed", { userId: user._id, ip: req.ip });
    res.json({ updated: true, hasPassword: true, token: sign(user) });
  } catch (e) {
    console.error("Password change error:", e.message);
    res.status(500).json({ error: "Could not update password." });
  }
});

router.post("/me/resume", requireAuth, meWriteLimit, upload.single("resume"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Attach a PDF or Word (.docx) file" });
    const detectedMime = detectResumeMime(req.file.buffer);
    if (!detectedMime) return res.status(400).json({ error: "Please upload a PDF or Word (.docx) file" });
    await fileToText(req.file.buffer);
    const user = await User.findById(req.user.id).select("+password");
    if (!user) return res.status(404).json({ error: "User not found" });
    if (!user.profile) user.profile = {};
    user.profile.savedResume = {
      data: req.file.buffer,
      mime: detectedMime,
      name: sanitizeFilename(req.file.originalname, "resume.pdf"),
      updatedAt: new Date(),
    };
    await user.save();
    res.json({ user: publicUser(user) });
  } catch (e) {
    const isClientErr = e.status === 400 || e.message?.includes("PDF") || e.message?.includes("Word");
    res.status(isClientErr ? 400 : 500).json({
      error: isClientErr ? e.message : "Could not save resume.",
    });
  }
});

router.get("/me/resume", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id).select("+profile.savedResume.data");
  const file = user?.profile?.savedResume;
  if (!file?.data?.length) return res.status(404).json({ error: "No saved resume" });
  const safeName = sanitizeFilename(file.name, "resume.pdf");
  const safeMime = detectResumeMime(file.data) || "application/octet-stream";
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", safeMime);
  res.setHeader(
    "Content-Disposition",
    `${safeMime === "application/pdf" ? "inline" : "attachment"}; filename="${safeName}"`
  );
  res.send(file.data);
});

router.delete("/me/resume", requireAuth, meWriteLimit, async (req, res) => {
  const user = await User.findById(req.user.id).select("+password");
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.profile) user.profile.savedResume = undefined;
  await user.save();
  res.json({ user: publicUser(user) });
});

// delete the account and everything tied to it
router.delete("/me", requireAuth, meWriteLimit, async (req, res) => {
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
    auditLog("auth.account_deleted", { userId: req.user.id, role: req.user.role, ip: req.ip });
    res.json({ deleted: true });
  } catch (e) {
    console.error("Delete account error:", e.message);
    res.status(500).json({ error: "Could not delete account." });
  }
});

export default router;
