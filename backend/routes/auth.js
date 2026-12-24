import Interview from "../models/Interview.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const sign = (u) =>
  jwt.sign({ id: u._id, role: u.role, name: u.name }, process.env.JWT_SECRET, { expiresIn: "7d" });

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role });

router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: "Missing fields" });
    if (password.length < 6) return res.status(400).json({ error: "Password too short" });
    if (await User.findOne({ email })) return res.status(409).json({ error: "Email already used" });
    const user = await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 10),
      role: role === "recruiter" ? "recruiter" : "candidate",
    });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: "Wrong email or password" });
    if (!user.password)
      return res.status(400).json({ error: "This account uses Google sign-in" });
    if (!(await bcrypt.compare(password, user.password)))
      return res.status(401).json({ error: "Wrong email or password" });
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/google", async (req, res) => {
  try {
    const { credential, role } = req.body;
    if (!credential) return res.status(400).json({ error: "Missing Google credential" });

    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const p = ticket.getPayload();
    if (!p?.email || !p.email_verified)
      return res.status(401).json({ error: "Google email not verified" });

    let user = await User.findOne({ email: p.email });
    if (!user) {
      user = await User.create({
        name: p.name || p.email.split("@")[0],
        email: p.email,
        googleId: p.sub,
        role: role === "recruiter" ? "recruiter" : "candidate",
      });
    } else if (!user.googleId) {
      user.googleId = p.sub;
      await user.save();
    }
    res.json({ token: sign(user), user: publicUser(user) });
  } catch (e) {
    res.status(401).json({ error: "Google sign-in failed" });
  }
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));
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
    await Interview.deleteMany({ candidate: req.user.id });
    await Job.deleteMany({ recruiter: req.user.id });
    await User.findByIdAndDelete(req.user.id);
    res.json({ deleted: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;