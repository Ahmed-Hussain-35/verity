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
import { inspectSebRequest } from "../utils/seb.js";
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

const usedOAuthJtis = new Set();
async function consumeOAuthJti(jti) {
  if (!jti) return false;
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (redisUrl && redisToken) {
    try {
      const res = await fetch(`${redisUrl.replace(/\/+$/, "")}/set/verity:jti:${encodeURIComponent(jti)}/1/EX/900/NX`, {
        method: "POST",
        headers: { Authorization: `Bearer ${redisToken}` },
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const d = await res.json();
        return d?.result === "OK";
      }
    } catch {}
  }
  if (usedOAuthJtis.has(jti)) return false;
  if (usedOAuthJtis.size >= 5000) usedOAuthJtis.clear();
  usedOAuthJtis.add(jti);
  return true;
}

function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === "production";
  res.cookie("verity_session", token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/api",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(res) {
  const isProd = process.env.NODE_ENV === "production";
  res.clearCookie("verity_session", {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/api",
  });
}

const getFrontendBase = () =>
  (process.env.FRONTEND_URL || "http://localhost:5173").split(",")[0].trim().replace(/\/+$/, "");

const safeNextPath = (raw, fallback = "/dashboard") => {
  const s = String(raw || "").trim();
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
};

function getOAuthProviderConfig(provider) {
  if (provider === "github") {
    return {
      label: "GitHub",
      clientId: process.env.GITHUB_CLIENT_ID || "",
      clientSecret: process.env.GITHUB_CLIENT_SECRET || "",
      idField: "githubId",
    };
  }
  if (provider === "linkedin") {
    return {
      label: "LinkedIn",
      clientId: process.env.LINKEDIN_CLIENT_ID || "",
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET || "",
      idField: "linkedinId",
    };
  }
  return null;
}

function buildOAuthUrl(provider, req, { mode, userId = "", role = "candidate", next }) {
  const cfg = getOAuthProviderConfig(provider);
  if (!cfg) return { error: "Unsupported OAuth provider" };
  if (!cfg.clientId || !cfg.clientSecret) {
    return {
      error: `${cfg.label} OAuth is not configured on the server yet (add ${provider.toUpperCase()}_CLIENT_ID and ${provider.toUpperCase()}_CLIENT_SECRET on Render).`,
    };
  }
  const backendBase = (process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  const callbackUrl = `${backendBase}/api/auth/oauth/${provider}/callback`;
  const state = jwt.sign(
    {
      typ: "oauth_state",
      provider,
      mode,
      userId: String(userId || ""),
      role: role === "recruiter" ? "recruiter" : "candidate",
      next: safeNextPath(next, mode === "connect" ? "/profile" : "/dashboard"),
      jti: crypto.randomBytes(12).toString("hex"),
    },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "10m" }
  );

  if (provider === "github") {
    const u = new URL("https://github.com/login/oauth/authorize");
    u.searchParams.set("client_id", cfg.clientId);
    u.searchParams.set("redirect_uri", callbackUrl);
    u.searchParams.set("scope", "read:user user:email");
    u.searchParams.set("state", state);
    return { url: u.toString() };
  }

  const u = new URL("https://www.linkedin.com/oauth/v2/authorization");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", cfg.clientId);
  u.searchParams.set("redirect_uri", callbackUrl);
  u.searchParams.set("scope", "openid profile email");
  u.searchParams.set("state", state);
  return { url: u.toString() };
}

async function fetchOAuthProfile(provider, code, callbackUrl, cfg) {
  if (provider === "github") {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: callbackUrl,
      }),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenData?.access_token) throw new Error("GitHub did not return an access token");

    const ghHeaders = {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Verity-Hiring-Platform",
    };
    const userRes = await fetch("https://api.github.com/user", { headers: ghHeaders });
    const ghUser = await userRes.json().catch(() => ({}));
    if (!ghUser?.id) throw new Error("Could not load GitHub profile");

    let verifiedEmail = "";
    const emailsRes = await fetch("https://api.github.com/user/emails", { headers: ghHeaders }).catch(() => null);
    if (emailsRes?.ok) {
      const emails = await emailsRes.json().catch(() => []);
      if (Array.isArray(emails)) {
        const primary = emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified);
        verifiedEmail = primary?.email ? String(primary.email).trim().toLowerCase() : "";
      }
    }

    return {
      providerId: String(ghUser.id),
      name: String(ghUser.name || ghUser.login || "GitHub User").slice(0, 80),
      displayName: ghUser.login ? `@${ghUser.login}` : ghUser.name || "GitHub",
      profileUrl: ghUser.html_url || (ghUser.login ? `https://github.com/${ghUser.login}` : ""),
      verifiedEmail,
    };
  }

  const tokenParams = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: callbackUrl,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });
  const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenParams.toString(),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenData?.access_token) throw new Error("LinkedIn did not return an access token");

  const infoRes = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const liUser = await infoRes.json().catch(() => ({}));
  if (!liUser?.sub) throw new Error("Could not load LinkedIn profile");

  return {
    providerId: String(liUser.sub),
    name: String(liUser.name || [liUser.given_name, liUser.family_name].filter(Boolean).join(" ") || "LinkedIn User").slice(0, 80),
    displayName: liUser.name || liUser.email || "LinkedIn Verified",
    profileUrl: "",
    verifiedEmail: liUser.email && liUser.email_verified ? String(liUser.email).trim().toLowerCase() : "",
  };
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
  emailVerified: Boolean(u.emailVerified || u.googleId || u.githubId || u.linkedinId),
  canVerifyEmail: isEmailConfigured(),
  hasPassword: Boolean(u.password),
  hasGoogle: Boolean(u.googleId),
  hasGithub: Boolean(u.githubId),
  hasLinkedin: Boolean(u.linkedinId),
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
    verifiedLinks: {
      github: Boolean(u.profile?.verifiedLinks?.github || u.githubId),
      linkedin: Boolean(u.profile?.verifiedLinks?.linkedin || u.linkedinId),
    },
    verifiedNames: {
      github: u.profile?.verifiedNames?.github || "",
      linkedin: u.profile?.verifiedNames?.linkedin || "",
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
    const emailSvcReady = isEmailConfigured();
    let rawOtp = "";
    let verifyOtpHash;
    let verifyOtpExpires;
    if (emailSvcReady) {
      rawOtp = String(crypto.randomInt(100000, 1000000));
      verifyOtpHash = crypto.createHash("sha256").update(rawOtp).digest("hex");
      verifyOtpExpires = new Date(Date.now() + 15 * 60 * 1000);
    }
    const user = await User.create({
      name: name.slice(0, 80),
      email,
      password: await hashPassword(rawPassword),
      role: role === "recruiter" ? "recruiter" : "candidate",
      emailVerified: false,
      ...(verifyOtpHash ? { verifyOtpHash, verifyOtpExpires, verifyOtpAttempts: 0 } : {}),
    });
    if (emailSvcReady && rawOtp) {
      sendEmail({
        to: email,
        subject: "Verify your Verity email",
        text: `Hi ${user.name},\n\nYour Verity verification code is: ${rawOtp}\n\nThis code expires in 15 minutes.`,
      }).catch((e) => console.error("Verification email send failed:", e.message));
    }
    auditLog("auth.register", { userId: user._id, role: user.role, ip: req.ip });
    const token = sign(user);
    setSessionCookie(res, token);
    res.json({ token, user: publicUser(user) });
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
      auditLog("auth.login_failed", { userId: user._id, ip: req.ip, detail: "oauth_only_account" });
      return res.status(400).json({ error: "This account uses social sign-in (Google, GitHub, or LinkedIn)" });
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
    const token = sign(user);
    setSessionCookie(res, token);
    res.json({ token, user: publicUser(user) });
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
        emailVerified: true,
        role: role === "recruiter" ? "recruiter" : "candidate",
      });
    } else if (!user.googleId) {
      auditLog("auth.google_conflict", { userId: user._id, ip: req.ip });
      return res.status(409).json({
        error: "An account with this email already exists. Sign in with your password or reset it via Forgot password.",
      });
    }
    auditLog("auth.google_login", { userId: user._id, role: user.role, ip: req.ip });
    const token = sign(user);
    setSessionCookie(res, token);
    res.json({ token, user: publicUser(user) });
  } catch {
    auditLog("auth.google_failed", { ip: req.ip, detail: "token_invalid" });
    res.status(401).json({ error: "Google sign-in failed" });
  }
});

router.get("/oauth/providers", (req, res) => {
  res.json({
    google: Boolean(process.env.GOOGLE_CLIENT_ID),
    github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    linkedin: Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET),
  });
});

router.get("/oauth/:provider", authLimit, (req, res) => {
  const provider = String(req.params.provider || "").toLowerCase();
  const next = safeNextPath(req.query.next, "/dashboard");
  const built = buildOAuthUrl(provider, req, {
    mode: "login",
    role: req.query.role,
    next,
  });
  if (built.error) {
    const front = getFrontendBase();
    return res.redirect(`${front}/login?oauth_error=${encodeURIComponent(built.error)}`);
  }
  res.redirect(built.url);
});

router.post("/oauth/:provider/connect", requireAuth, meWriteLimit, (req, res) => {
  const provider = String(req.params.provider || "").toLowerCase();
  const built = buildOAuthUrl(provider, req, {
    mode: "connect",
    userId: req.user.id,
    next: "/profile",
  });
  if (built.error) return res.status(503).json({ error: built.error });
  res.json({ url: built.url });
});

router.get("/oauth/:provider/callback", authLimit, async (req, res) => {
  const provider = String(req.params.provider || "").toLowerCase();
  const front = getFrontendBase();
  const cfg = getOAuthProviderConfig(provider);
  const failRedirect = (msg, fallbackPath = "/login") =>
    res.redirect(`${front}${fallbackPath}?oauth_error=${encodeURIComponent(msg)}`);

  if (!cfg || !cfg.clientId || !cfg.clientSecret) {
    return failRedirect("OAuth provider is not configured.");
  }

  let decoded;
  try {
    decoded = jwt.verify(String(req.query.state || ""), getJwtSecret(), { algorithms: ["HS256"] });
    if (decoded?.typ !== "oauth_state" || decoded.provider !== provider || !(await consumeOAuthJti(decoded.jti))) {
      throw new Error("Invalid OAuth state");
    }
  } catch {
    return failRedirect("OAuth session expired or invalid. Please try again.");
  }

  const returnPath = decoded.mode === "connect" ? "/profile" : "/login";
  if (req.query.error) {
    return failRedirect(`${cfg.label} sign-in was cancelled.`, returnPath);
  }
  const code = String(req.query.code || "");
  if (!code) return failRedirect("Missing authorization code.", returnPath);

  try {
    const backendBase = (process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
    const callbackUrl = `${backendBase}/api/auth/oauth/${provider}/callback`;
    const prof = await fetchOAuthProfile(provider, code, callbackUrl, cfg);

    let user;
    if (decoded.mode === "connect") {
      user = await User.findById(decoded.userId).select("+password");
      if (!user) return failRedirect("Account not found.", "/login");
      const taken = await User.findOne({ [cfg.idField]: prof.providerId, _id: { $ne: user._id } }).select("_id").lean();
      if (taken) {
        return failRedirect(`This ${cfg.label} account is already linked to another Verity account.`, "/profile");
      }
      user[cfg.idField] = prof.providerId;
      if (!user.profile) user.profile = {};
      if (!user.profile.links) user.profile.links = {};
      if (!user.profile.verifiedLinks) user.profile.verifiedLinks = {};
      if (!user.profile.verifiedNames) user.profile.verifiedNames = {};
      if (prof.profileUrl) user.profile.links[provider] = prof.profileUrl;
      user.profile.verifiedLinks[provider] = true;
      user.profile.verifiedNames[provider] = prof.displayName;
      await user.save();
      auditLog(`auth.${provider}_connected`, { userId: user._id, ip: req.ip });
    } else {
      user = await User.findOne({ [cfg.idField]: prof.providerId }).select("+password");
      if (!user && prof.verifiedEmail) {
        const existingByEmail = await User.findOne({ email: prof.verifiedEmail }).select("_id").lean();
        if (existingByEmail) {
          return failRedirect(
            `An account with ${prof.verifiedEmail} already exists. Sign in with your password or Google first, then connect ${cfg.label} from Profile.`,
            "/login"
          );
        }
      }
      if (!user) {
        if (!prof.verifiedEmail) {
          return failRedirect(`Your ${cfg.label} account does not have a verified email address.`, "/login");
        }
        user = await User.create({
          name: prof.name,
          email: prof.verifiedEmail,
          [cfg.idField]: prof.providerId,
          emailVerified: true,
          role: decoded.role === "recruiter" ? "recruiter" : "candidate",
          profile: {
            links: prof.profileUrl ? { [provider]: prof.profileUrl } : {},
            verifiedLinks: { [provider]: true },
            verifiedNames: { [provider]: prof.displayName },
          },
        });
      }
      auditLog(`auth.${provider}_login`, { userId: user._id, role: user.role, ip: req.ip });
    }

    const handoffCode = jwt.sign(
      {
        typ: "oauth_handoff",
        userId: String(user._id),
        mode: decoded.mode,
        provider,
        next: safeNextPath(decoded.next, decoded.mode === "connect" ? "/profile" : "/dashboard"),
        jti: crypto.randomBytes(12).toString("hex"),
      },
      getJwtSecret(),
      { algorithm: "HS256", expiresIn: "90s" }
    );
    res.redirect(`${front}/oauth/callback?code=${encodeURIComponent(handoffCode)}`);
  } catch (err) {
    console.error(`OAuth ${provider} error:`, err.message);
    return failRedirect(`${cfg.label} authentication failed. Please try again.`, returnPath);
  }
});

router.post("/oauth/exchange", authLimit, async (req, res) => {
  try {
    const code = String(req.body?.code || "");
    if (!code) return res.status(400).json({ error: "Missing OAuth exchange code" });
    const decoded = jwt.verify(code, getJwtSecret(), { algorithms: ["HS256"] });
    if (decoded?.typ !== "oauth_handoff" || !(await consumeOAuthJti(decoded.jti))) {
      return res.status(401).json({ error: "OAuth code is invalid or already used" });
    }
    const user = await User.findById(decoded.userId).select("+password");
    if (!user) return res.status(404).json({ error: "Account not found" });
    const token = sign(user);
    setSessionCookie(res, token);
    res.json({
      token,
      user: publicUser(user),
      mode: decoded.mode,
      provider: decoded.provider,
      next: safeNextPath(decoded.next, decoded.mode === "connect" ? "/profile" : "/dashboard"),
    });
  } catch {
    res.status(401).json({ error: "OAuth session expired. Please try again." });
  }
});

router.post("/seb-exchange", authLimit, async (req, res) => {
  try {
    const sebCheck = inspectSebRequest(req);
    if (!sebCheck.uaIsSeb) {
      return res.status(403).json({ error: "Open this launch link inside Safe Exam Browser (SEB)." });
    }
    const code = String(req.body?.code || "");
    if (!code) return res.status(400).json({ error: "Missing SEB launch code" });
    const decoded = jwt.verify(code, getJwtSecret(), { algorithms: ["HS256"] });
    if (decoded?.typ !== "seb_handoff" || !(await consumeOAuthJti(decoded.jti))) {
      return res.status(401).json({ error: "SEB launch ticket expired or already used. Return to Verity and relaunch." });
    }
    const user = await User.findById(decoded.userId).select("+password");
    if (!user || user.role !== "candidate") {
      return res.status(403).json({ error: "Candidate account not found" });
    }
    const token = sign(user);
    setSessionCookie(res, token);
    auditLog("auth.seb_handoff", { userId: user._id, ip: req.ip });
    res.json({
      token,
      user: publicUser(user),
      next: safeNextPath(decoded.next, "/dashboard"),
    });
  } catch {
    res.status(401).json({ error: "SEB launch ticket expired or invalid." });
  }
});

router.delete("/oauth/:provider", requireAuth, meWriteLimit, async (req, res) => {
  const provider = String(req.params.provider || "").toLowerCase();
  const cfg = getOAuthProviderConfig(provider);
  if (!cfg) return res.status(400).json({ error: "Unsupported provider" });
  const user = await User.findById(req.user.id).select("+password");
  if (!user) return res.status(404).json({ error: "User not found" });

  user[cfg.idField] = undefined;
  if (user.profile?.verifiedLinks) user.profile.verifiedLinks[provider] = false;
  if (user.profile?.verifiedNames) user.profile.verifiedNames[provider] = "";
  if (req.query.keepLink !== "1" && user.profile?.links) {
    user.profile.links[provider] = "";
  }
  await user.save();
  auditLog(`auth.${provider}_disconnected`, { userId: user._id, ip: req.ip });
  res.json({ user: publicUser(user) });
});

router.post("/logout", requireAuth, async (req, res) => {
  await User.updateOne({ _id: req.user.id }, { $inc: { tokenVersion: 1 } }).catch(() => {});
  clearSessionCookie(res);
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
    const token = sign(user);
    setSessionCookie(res, token);
    res.json({ updated: true, hasPassword: true, token });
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

router.post("/resend-verification", requireAuth, meWriteLimit, async (req, res) => {
  try {
    if (!isEmailConfigured()) {
      return res.status(503).json({ error: "Email delivery is not configured on this server yet." });
    }
    const user = await User.findById(req.user.id).select("+verifyOtpHash +verifyOtpExpires +verifyOtpAttempts");
    if (!user) return res.status(404).json({ error: "User not found" });
    if (user.emailVerified) return res.json({ verified: true, message: "Email is already verified." });

    const rawOtp = String(crypto.randomInt(100000, 1000000));
    user.verifyOtpHash = crypto.createHash("sha256").update(rawOtp).digest("hex");
    user.verifyOtpExpires = new Date(Date.now() + 15 * 60 * 1000);
    user.verifyOtpAttempts = 0;
    await user.save();

    await sendEmail({
      to: user.email,
      subject: "Verify your Verity email",
      text: `Hi ${user.name},\n\nYour Verity verification code is: ${rawOtp}\n\nThis code expires in 15 minutes.`,
    });
    auditLog("auth.verification_sent", { userId: user._id, ip: req.ip });
    res.json({ sent: true, message: `Verification code sent to ${user.email}` });
  } catch (e) {
    console.error("Resend verification error:", e.message);
    res.status(500).json({ error: "Could not send verification email." });
  }
});

router.post("/verify-email", requireAuth, authLimit, async (req, res) => {
  try {
    const code = String(req.body?.code || "").trim();
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: "Enter the 6-digit verification code from your email." });
    }
    const user = await User.findById(req.user.id).select("+password +verifyOtpHash +verifyOtpExpires +verifyOtpAttempts");
    if (!user) return res.status(404).json({ error: "User not found" });
    if (user.emailVerified) return res.json({ user: publicUser(user) });

    if ((user.verifyOtpAttempts || 0) >= 5) {
      return res.status(429).json({ error: "Too many wrong codes. Request a fresh verification code." });
    }
    if (!user.verifyOtpHash || !user.verifyOtpExpires || user.verifyOtpExpires <= new Date()) {
      return res.status(400).json({ error: "Verification code expired. Request a new code." });
    }
    const hash = crypto.createHash("sha256").update(code).digest("hex");
    if (hash !== user.verifyOtpHash) {
      user.verifyOtpAttempts = (user.verifyOtpAttempts || 0) + 1;
      await user.save();
      return res.status(400).json({ error: "Incorrect verification code." });
    }

    user.emailVerified = true;
    user.verifyOtpHash = undefined;
    user.verifyOtpExpires = undefined;
    user.verifyOtpAttempts = 0;
    await user.save();
    auditLog("auth.email_verified", { userId: user._id, ip: req.ip });
    res.json({ user: publicUser(user) });
  } catch (e) {
    console.error("Verify email error:", e.message);
    res.status(500).json({ error: "Could not verify email." });
  }
});

router.get("/me/export", requireAuth, async (req, res) => {
  try {
    const [user, apps, interviews, jobs] = await Promise.all([
      User.findById(req.user.id).select("-password -resetTokenHash -resetExpires -verifyOtpHash -profile.savedResume.data").lean(),
      Application.find({ candidate: req.user.id }).select("-resumeFile.data").lean(),
      Interview.find({ candidate: req.user.id }).select("-fallbackQuestions -proctoring.snapshots.image").lean(),
      req.user.role === "recruiter" ? Job.find({ recruiter: req.user.id }).select("-sebConfigSalt -sebConfigKeyHash").lean() : Promise.resolve([]),
    ]);
    if (!user) return res.status(404).json({ error: "User not found" });
    auditLog("auth.data_exported", { userId: req.user.id, role: req.user.role, ip: req.ip });
    res.setHeader("Content-Disposition", 'attachment; filename="verity-personal-data-export.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      account: user,
      applications: apps,
      interviews,
      postedJobs: jobs,
    });
  } catch (e) {
    console.error("Export data error:", e.message);
    res.status(500).json({ error: "Could not export account data." });
  }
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
