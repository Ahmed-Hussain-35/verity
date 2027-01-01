import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import multer from "multer";
import { fileToText, parseJobDescription } from "../services/resume.js";
import { Router } from "express";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import Interview from "../models/Interview.js";
import User from "../models/User.js";
import { getJwtSecret, requireAuth, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { consumeDailyAiQuota, safeErrorMessage } from "../utils/security.js";
import { isEmailConfigured } from "../services/email.js";
import { buildSebConfigXml, computeSebConfigKeyHash } from "../utils/seb.js";
import { buildSitemapXml, getPrimaryFrontendUrl, pingIndexNow } from "../utils/seo.js";

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.in",
  "yahoo.co.uk",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "rediffmail.com",
]);

const PROTECTED_BRAND_DOMAINS = {
  google: ["google.com", "youtube.com", "deepmind.com"],
  alphabet: ["abc.xyz", "google.com"],
  microsoft: ["microsoft.com", "github.com", "linkedin.com"],
  amazon: ["amazon.com", "amazon.in", "aws.amazon.com"],
  aws: ["amazon.com", "aws.amazon.com"],
  apple: ["apple.com"],
  meta: ["meta.com", "fb.com", "instagram.com", "whatsapp.com"],
  facebook: ["fb.com", "meta.com"],
  netflix: ["netflix.com"],
  openai: ["openai.com"],
  anthropic: ["anthropic.com"],
  nvidia: ["nvidia.com"],
  tesla: ["tesla.com"],
  uber: ["uber.com"],
  stripe: ["stripe.com"],
  flipkart: ["flipkart.com"],
  zomato: ["zomato.com"],
  swiggy: ["swiggy.in", "swiggy.com"],
};

function normalizeWebsite(raw) {
  const s = String(raw || "").trim();
  if (!s) return { url: "", host: "" };
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return { url: u.href, host: u.hostname.replace(/^www\./i, "").toLowerCase() };
  } catch {
    return { url: "", host: "" };
  }
}

export function evaluateCompanyTrust(recruiterUser, companyName) {
  const email = String(recruiterUser?.email || "").toLowerCase();
  const domain = email.includes("@") ? email.split("@")[1] : "";
  const isWorkEmail = Boolean(domain && !FREE_EMAIL_DOMAINS.has(domain));
  const words = String(companyName || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const compact = words.join("");
  const matchedBrand = Object.keys(PROTECTED_BRAND_DOMAINS).find(
    (b) => words.includes(b) || compact === b || compact.startsWith(b)
  );
  if (matchedBrand) {
    const officialDomains = PROTECTED_BRAND_DOMAINS[matchedBrand];
    const domainAllowed = officialDomains.some((d) => domain === d || domain.endsWith(`.${d}`));
    if (!domainAllowed) {
      return {
        error: `Posting under "${companyName}" requires signing in with an official company email (${officialDomains[0]}).`,
      };
    }
  }
  const site = normalizeWebsite(recruiterUser?.profile?.links?.portfolio);
  return {
    companyVerified: Boolean(recruiterUser?.emailVerified && isWorkEmail),
    companyDomain: isWorkEmail ? domain : site.host || "",
    companyWebsite: site.url || "",
  };
}

const router = Router();
const parseLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 15,
  message: "Too many JD parse requests. Please wait a few minutes.",
});
const jobWriteLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: "Too many job changes. Please wait a few minutes.",
});
const sebLaunchLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  message: "Too many SEB launch requests. Please wait a moment.",
});

async function buildCandidateSebPayload({ job, userId, applicationId, req }) {
  const frontendBase = (process.env.FRONTEND_URL || req.headers.origin || "http://localhost:5173")
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");
  let nextPath = `/jobs/${job._id}`;

  const appId = String(applicationId || "").trim();
  if (appId && mongoose.Types.ObjectId.isValid(appId)) {
    const app = await Application.findOne({ _id: appId, candidate: userId, job: job._id }).select("_id").lean();
    if (app) {
      nextPath = `/lobby/${app._id}`;
    }
  }

  const handoffToken = jwt.sign(
    {
      typ: "seb_handoff",
      userId: String(userId),
      next: nextPath,
      jti: crypto.randomBytes(12).toString("hex"),
    },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "10m" }
  );
  const startUrl = `${frontendBase}/seb-handoff?code=${encodeURIComponent(handoffToken)}`;
  const xml = buildSebConfigXml({ startUrl, examKey: job.sebConfigSalt || String(job._id) });
  const slug = (job.title || "interview").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return { xml, slug };
}

function sendSebFile(res, { xml, slug }) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/seb; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="verity-${slug}.seb"`);
  res.send(xml);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const EXPERIENCES = ["fresher", "1-3", "3-5", "5+"];
const JOB_TYPES = ["full-time", "internship", "part-time", "contract"];
const ROUNDS = ["hr", "technical", "behavioral"];
const PUBLIC_FIELDS =
  "title company companyVerified companyDomain companyWebsite location jobType description requirements responsibilities salary openings deadline skills minCgpa experience interview atsCutoff sebRequired status createdAt";

function makeJoinCode() {
  return `VRT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

const openJobFilter = () => ({
  status: "open",
  $or: [{ deadline: null }, { deadline: { $gt: new Date() } }],
});

// Dynamic XML sitemap listing public routes + all open, non-expired jobs
router.get("/sitemap.xml", async (req, res) => {
  const base = getPrimaryFrontendUrl() || String(req.headers.origin || "").replace(/\/+$/, "");
  if (!base) {
    return res.status(404).type("text/plain").send("FRONTEND_URL not configured");
  }
  const jobs = await Job.find(openJobFilter()).select("_id updatedAt createdAt").sort({ updatedAt: -1 }).limit(500).lean();
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.send(buildSitemapXml(base, jobs));
});

// Public job board preview (for landing page, no login needed)
router.get("/public", async (req, res) => {
  const jobs = await Job.find(openJobFilter())
    .select(PUBLIC_FIELDS)
    .sort({ createdAt: -1 })
    .limit(20);
  res.json(jobs);
});

// Public shareable job lookup by ID or join code
router.get("/public/:idOrCode", async (req, res) => {
  try {
    const key = String(req.params.idOrCode || "").trim();
    const byId = mongoose.Types.ObjectId.isValid(key) ? { _id: key } : null;
    const job = await Job.findOne({
      ...openJobFilter(),
      ...(byId ? { $or: [byId, { joinCode: key.toUpperCase() }] } : { joinCode: key.toUpperCase() }),
    }).select(PUBLIC_FIELDS);
    if (!job) return res.status(404).json({ error: "Job not found, closed, or past deadline" });
    res.json(job);
  } catch {
    res.status(400).json({ error: "Invalid job link or code" });
  }
});

// Signed 1-click sebs:// config fetch invoked directly by the Safe Exam Browser desktop client
router.get("/:id/seb-launch", sebLaunchLimit, async (req, res) => {
  try {
    const token = String(req.query.t || "");
    if (!token) return res.status(401).json({ error: "Missing SEB launch ticket" });
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (decoded?.typ !== "seb_launch" || String(decoded.jobId) !== String(req.params.id)) {
      return res.status(401).json({ error: "Invalid SEB launch ticket" });
    }
    const job = await Job.findById(req.params.id).select("title status deadline sebRequired sebConfigSalt").lean();
    if (!job || job.status !== "open") return res.status(404).json({ error: "Job not found or closed" });
    if (job.deadline && new Date(job.deadline) < new Date()) {
      return res.status(410).json({ error: "The application deadline for this job has passed" });
    }
    const payload = await buildCandidateSebPayload({
      job,
      userId: decoded.userId,
      applicationId: decoded.applicationId,
      req,
    });
    sendSebFile(res, payload);
  } catch {
    res.status(401).json({ error: "SEB launch ticket expired or invalid. Generate a new link from Verity." });
  }
});

router.use(requireAuth);

// Read an uploaded job description file and return fields to prefill the form
router.post(
  "/parse-jd",
  requireRole("recruiter"),
  parseLimit,
  upload.single("jd"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ error: "Attach the job description as a PDF or Word file" });
      }

      const text = await fileToText(req.file.buffer);
      await consumeDailyAiQuota(req.user.id, "llm");
      res.json(await parseJobDescription(text));
    } catch (e) {
      const isClientErr = e.status === 400 || e.status === 429 || e.message?.includes("PDF") || e.message?.includes("Word");
      res.status(e.status === 429 ? 429 : isClientErr ? 400 : 500).json({
        error: isClientErr ? e.message : "Could not parse job description.",
      });
    }
  }
);

// job board: every open, non-expired job (candidates and recruiters)
router.get("/", async (req, res) => {
  const jobs = await Job.find(openJobFilter())
    .select(PUBLIC_FIELDS)
    .sort({ createdAt: -1 })
    .limit(100);
  res.json(jobs);
});

// a recruiter's own or shared jobs with applicant counts
router.get("/mine", requireRole("recruiter"), async (req, res) => {
  const jobs = await Job.find({
    $or: [{ recruiter: req.user.id }, { collaborators: req.user.id }],
  })
    .populate("collaborators", "name email")
    .sort({ createdAt: -1 })
    .lean();
  const jobIds = jobs.map((j) => j._id);
  const stats = jobIds.length
    ? await Application.aggregate([
        { $match: { job: { $in: jobIds } } },
        {
          $group: {
            _id: "$job",
            applicantCount: { $sum: 1 },
            interviewedCount: {
              $sum: {
                $cond: [{ $in: ["$status", ["interviewed", "shortlisted", "rejected"]] }, 1, 0],
              },
            },
          },
        },
      ])
    : [];
  const byJob = new Map(stats.map((s) => [String(s._id), s]));
  res.json(
    jobs.map((j) => {
      const s = byJob.get(String(j._id));
      return {
        ...j,
        isOwner: String(j.recruiter) === req.user.id,
        applicantCount: s?.applicantCount || 0,
        interviewedCount: s?.interviewedCount || 0,
      };
    })
  );
});

router.post("/:id/seb-ticket", sebLaunchLimit, requireRole("candidate"), async (req, res) => {
  try {
    const job = await Job.findById(req.params.id).select("title status deadline sebRequired").lean();
    if (!job || job.status !== "open") return res.status(404).json({ error: "Job not found or closed" });
    if (job.deadline && new Date(job.deadline) < new Date()) {
      return res.status(410).json({ error: "The application deadline for this job has passed" });
    }
    const appId = String(req.body?.applicationId || "").trim();
    const launchToken = jwt.sign(
      {
        typ: "seb_launch",
        jobId: String(job._id),
        userId: String(req.user.id),
        applicationId: appId,
      },
      getJwtSecret(),
      { algorithm: "HS256", expiresIn: "10m" }
    );
    const backendBase = (process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`)
      .split(",")[0]
      .trim()
      .replace(/\/+$/, "");
    const launchUrl = `${backendBase
      .replace(/^https:\/\//i, "sebs://")
      .replace(/^http:\/\//i, "seb://")}/api/jobs/${job._id}/seb-launch?t=${encodeURIComponent(launchToken)}`;
    res.json({ launchUrl });
  } catch {
    res.status(400).json({ error: "Invalid job id" });
  }
});

router.get("/:id/seb-config", sebLaunchLimit, async (req, res) => {
  try {
    const job = await Job.findById(req.params.id).select("title status deadline sebRequired sebConfigSalt").lean();
    if (!job || job.status !== "open") return res.status(404).json({ error: "Job not found or closed" });
    if (job.deadline && new Date(job.deadline) < new Date()) {
      return res.status(410).json({ error: "The application deadline for this job has passed" });
    }
    const payload = await buildCandidateSebPayload({
      job,
      userId: req.user.id,
      applicationId: req.query.applicationId,
      req,
    });
    sendSebFile(res, payload);
  } catch {
    res.status(400).json({ error: "Invalid job id" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const job = await Job.findById(req.params.id).lean();
    const owner =
      job &&
      (String(job.recruiter) === req.user.id ||
        (job.collaborators || []).some((c) => String(c) === req.user.id));
    const expired = job?.deadline && new Date(job.deadline) < new Date();

    if (!job || (!owner && (job.status !== "open" || expired))) {
      return res.status(404).json({ error: "Not found" });
    }

    if (!owner) {
      delete job.recruiter;
      delete job.collaborators;
      delete job.joinCode;
      delete job.sebConfigSalt;
      delete job.sebConfigKeyHash;
      delete job.showCandidateReport;
    }
    res.json(job);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

function validateJobFields(b, existing = null) {
  const title = b.title !== undefined ? b.title?.trim() : existing?.title;
  const company = b.company !== undefined ? b.company?.trim() : existing?.company;
  const description = b.description !== undefined ? b.description?.trim() : existing?.description;

  if (!title || !company || !description) {
    return { error: "Title, company and description are required" };
  }
  if (description.length < 30) {
    return { error: "Add a fuller job description (at least 30 characters)" };
  }

  let skills = existing?.skills || [];
  if (b.skills !== undefined) {
    const raw = Array.isArray(b.skills) ? b.skills : String(b.skills || "").split(",");
    skills = raw.map((s) => String(s).trim()).filter(Boolean).slice(0, 25);
  }
  if (skills.length < 3) {
    return { error: "Add at least 3 required skills" };
  }

  const roundsInput = b.rounds ?? b.interview?.rounds;
  const rounds = Array.isArray(roundsInput)
    ? ROUNDS.filter((r) => roundsInput.includes(r))
    : existing?.interview?.rounds || ROUNDS;
  if (!rounds.length) {
    return { error: "Pick at least one interview round" };
  }

  let minCgpa = existing?.minCgpa;
  if (b.minCgpa !== undefined) {
    if (b.minCgpa === "" || b.minCgpa == null) {
      minCgpa = undefined;
    } else {
      minCgpa = Number(b.minCgpa);
      if (Number.isNaN(minCgpa) || minCgpa < 0 || minCgpa > 10) {
        return { error: "Minimum CGPA must be between 0 and 10" };
      }
    }
  }

  const modeInput = b.mode ?? b.interview?.mode;
  const mode =
    modeInput === "fixed" || modeInput === "dynamic"
      ? modeInput
      : existing?.interview?.mode || "dynamic";

  const atsCutoff =
    b.atsCutoff !== undefined
      ? Math.min(100, Math.max(0, Number(b.atsCutoff) || 0))
      : existing?.atsCutoff ?? 50;

  const openings =
    b.openings !== undefined && b.openings !== ""
      ? Math.min(500, Math.max(1, Number(b.openings) || 1))
      : existing?.openings ?? 1;

  let deadline = existing?.deadline;
  if (b.deadline !== undefined) {
    if (!b.deadline) {
      deadline = undefined;
    } else {
      const s = String(b.deadline).trim();
      const normalized = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T23:59:59.999Z` : s;
      const d = new Date(normalized);
      if (Number.isNaN(d.getTime())) {
        return { error: "Invalid application deadline date" };
      }
      deadline = d;
    }
  }

  return {
    fields: {
      title,
      company,
      location: b.location !== undefined ? b.location?.trim() || "Remote" : existing?.location || "Remote",
      jobType: JOB_TYPES.includes(b.jobType) ? b.jobType : existing?.jobType || "full-time",
      description,
      requirements:
        b.requirements !== undefined ? String(b.requirements).trim().slice(0, 3000) : existing?.requirements || "",
      responsibilities:
        b.responsibilities !== undefined
          ? String(b.responsibilities).trim().slice(0, 3000)
          : existing?.responsibilities || "",
      salary: b.salary !== undefined ? String(b.salary).trim().slice(0, 100) : existing?.salary || "",
      openings,
      deadline,
      skills,
      minCgpa,
      experience: EXPERIENCES.includes(b.experience) ? b.experience : existing?.experience || "fresher",
      interview: { rounds, mode },
      atsCutoff,
      showCandidateReport:
        b.showCandidateReport !== undefined
          ? b.showCandidateReport === true
          : existing?.showCandidateReport ?? false,
      sebRequired:
        b.sebRequired !== undefined
          ? b.sebRequired === true
          : existing?.sebRequired ?? false,
    },
  };
}

router.post("/", requireRole("recruiter"), jobWriteLimit, async (req, res) => {
  try {
    const parsed = validateJobFields(req.body || {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const recruiterUser = await User.findById(req.user.id)
      .select("email emailVerified googleId githubId linkedinId +verifyOtpHash profile.links.portfolio")
      .lean();
    if (
      isEmailConfigured() &&
      recruiterUser &&
      !recruiterUser.emailVerified &&
      !recruiterUser.googleId &&
      !recruiterUser.githubId &&
      !recruiterUser.linkedinId &&
      recruiterUser.verifyOtpHash
    ) {
      return res.status(403).json({
        error: "Verify your email address in Profile before publishing jobs.",
      });
    }
    const trust = evaluateCompanyTrust(recruiterUser, parsed.fields.company);
    if (trust.error) return res.status(400).json({ error: trust.error });

    const sebSalt = crypto.randomBytes(16).toString("hex");
    const frontendBase = (process.env.FRONTEND_URL || "http://localhost:5173").split(",")[0].trim().replace(/\/+$/, "");

    let job;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        job = await Job.create({
          recruiter: req.user.id,
          joinCode: makeJoinCode(),
          ...parsed.fields,
          sebConfigSalt: sebSalt,
          sebConfigKeyHash: computeSebConfigKeyHash({ startUrl: `${frontendBase}/open-roles`, examKey: sebSalt }),
          companyVerified: trust.companyVerified,
          companyDomain: trust.companyDomain,
          companyWebsite: trust.companyWebsite,
        });
        break;
      } catch (err) {
        if (err?.code === 11000 && attempt < 2) continue;
        throw err;
      }
    }

    pingIndexNow([`/jobs/${job._id}`, "/roles"]).catch(() => {});
    res.json(job);
  } catch (e) {
    console.error("Create job error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not post job.") });
  }
});

// update job status or edit job settings
router.patch("/:id", requireRole("recruiter"), jobWriteLimit, async (req, res) => {
  try {
    const job = await Job.findOne({
      _id: req.params.id,
      recruiter: req.user.id,
    });

    if (!job) return res.status(404).json({ error: "Not found" });

    if (["open", "closed"].includes(req.body.status)) {
      job.status = req.body.status;
    }

    const keys = Object.keys(req.body || {}).filter((k) => k !== "status");
    if (keys.length > 0) {
      const parsed = validateJobFields(req.body, job);
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      const recruiterUser = await User.findById(req.user.id).select("email profile.links.portfolio").lean();
      const trust = evaluateCompanyTrust(recruiterUser, parsed.fields.company);
      if (trust.error) return res.status(400).json({ error: trust.error });
      Object.assign(job, parsed.fields, trust);
    }
    if (!job.joinCode) job.joinCode = makeJoinCode();

    await job.save();
    if (job.status === "open") {
      pingIndexNow([`/jobs/${job._id}`, "/roles"]).catch(() => {});
    }
    res.json(job);
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid id" });
    console.error("Update job error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not update job.") });
  }
});

router.post("/:id/collaborators", requireRole("recruiter"), async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Enter a teammate recruiter's email" });
    const job = await Job.findOne({ _id: req.params.id, recruiter: req.user.id });
    if (!job) return res.status(404).json({ error: "Only the job owner can manage team access" });

    const mate = await User.findOne({ email }).select("name email role");
    if (!mate || mate.role !== "recruiter") {
      return res.status(404).json({
        error: "No recruiter account found for that email. Ask your teammate to sign up as a Recruiter first.",
      });
    }
    if (String(mate._id) === req.user.id) {
      return res.status(400).json({ error: "You are already the job owner." });
    }
    if ((job.collaborators || []).some((c) => String(c) === String(mate._id))) {
      return res.status(409).json({ error: "This teammate already has access to this job." });
    }
    job.collaborators = [...(job.collaborators || []), mate._id];
    await job.save();
    await job.populate("collaborators", "name email");
    res.json({ collaborators: job.collaborators });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid job id" });
    console.error("Add collaborator error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not add collaborator.") });
  }
});

router.delete("/:id/collaborators/:userId", requireRole("recruiter"), async (req, res) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, recruiter: req.user.id });
    if (!job) return res.status(404).json({ error: "Only the job owner can manage team access" });
    job.collaborators = (job.collaborators || []).filter((c) => String(c) !== req.params.userId);
    await job.save();
    await job.populate("collaborators", "name email");
    res.json({ collaborators: job.collaborators });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid id" });
    console.error("Update job error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not update job.") });
  }
});

router.delete("/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const job = await Job.findOneAndDelete({
      _id: req.params.id,
      recruiter: req.user.id,
    });

    if (!job) return res.status(404).json({ error: "Not found" });

    await Promise.all([
      Application.deleteMany({ job: job._id }),
      Interview.deleteMany({ job: job._id }),
    ]);
    res.json({ deleted: true });
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

export default router;
