/*import multer from "multer";
import { fileToText, parseJobDescription } from "../services/resume.js";
import { Router } from "express";
import Job from "../models/Job.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const EXPERIENCES = ["fresher", "1-3", "3-5", "5+"];
const JOB_TYPES = ["full-time", "internship", "part-time", "contract"];
const ROUNDS = ["hr", "technical", "behavioral"];

// job board: every open job (candidates and recruiters)
router.get("/", async (req, res) => {
  const jobs = await Job.find({ status: "open" }).sort({ createdAt: -1 });
  res.json(jobs);
});

// a recruiter's own jobs
router.get("/mine", requireRole("recruiter"), async (req, res) => {
  const jobs = await Job.find({ recruiter: req.user.id }).sort({ createdAt: -1 });
  res.json(jobs);
});

router.get("/:id", async (req, res) => {
  try {
    const job = await Job.findById(req.params.id);
    const owner = job && String(job.recruiter) === req.user.id;
    if (!job || (job.status !== "open" && !owner)) return res.status(404).json({ error: "Not found" });
    res.json(job);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

router.post("/", requireRole("recruiter"), async (req, res) => {
  try {
    const b = req.body;
    const title = b.title?.trim();
    const company = b.company?.trim();
    const description = b.description?.trim();
    if (!title || !company || !description)
      return res.status(400).json({ error: "Title, company and description are required" });
    if (description.length < 30)
      return res.status(400).json({ error: "Add a fuller job description (at least 30 characters)" });

    let skills = Array.isArray(b.skills) ? b.skills : String(b.skills || "").split(",");
    skills = skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 25);

    const rounds = Array.isArray(b.rounds) ? ROUNDS.filter((r) => b.rounds.includes(r)) : ROUNDS;
    if (!rounds.length) return res.status(400).json({ error: "Pick at least one interview round" });

    let minCgpa;
    if (b.minCgpa !== "" && b.minCgpa != null) {
      minCgpa = Number(b.minCgpa);
      if (Number.isNaN(minCgpa) || minCgpa < 0 || minCgpa > 10)
        return res.status(400).json({ error: "Minimum CGPA must be between 0 and 10" });
    }

    const job = await Job.create({
      recruiter: req.user.id,
      title,
      company,
      location: b.location?.trim() || "Remote",
      jobType: JOB_TYPES.includes(b.jobType) ? b.jobType : "full-time",
      description,
      skills,
      minCgpa,
      experience: EXPERIENCES.includes(b.experience) ? b.experience : "fresher",
      interview: { rounds, mode: b.mode === "fixed" ? "fixed" : "dynamic" },
      atsCutoff: Math.min(100, Math.max(0, Number(b.atsCutoff) || 50)),
    });
    res.json(job);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// open or close a job
router.patch("/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, recruiter: req.user.id });
    if (!job) return res.status(404).json({ error: "Not found" });
    if (["open", "closed"].includes(req.body.status)) job.status = req.body.status;
    await job.save();
    res.json(job);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

router.delete("/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const job = await Job.findOneAndDelete({ _id: req.params.id, recruiter: req.user.id });
    if (!job) return res.status(404).json({ error: "Not found" });
    res.json({ deleted: true });
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

export default router;
*/

import multer from "multer";
import { fileToText, parseJobDescription } from "../services/resume.js";
import { Router } from "express";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Read an uploaded job description file and return fields to prefill the form
router.post(
  "/parse-jd",
  requireRole("recruiter"),
  upload.single("jd"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ error: "Attach the job description as a PDF or Word file" });
      }

      const text = await fileToText(req.file.buffer);
      res.json(await parseJobDescription(text));
    } catch (e) {
      res
        .status(e.message?.includes("PDF") ? 400 : 500)
        .json({ error: e.message });
    }
  }
);

const EXPERIENCES = ["fresher", "1-3", "3-5", "5+"];
const JOB_TYPES = ["full-time", "internship", "part-time", "contract"];
const ROUNDS = ["hr", "technical", "behavioral"];

// job board: every open job (candidates and recruiters)
router.get("/", async (req, res) => {
  const jobs = await Job.find({ status: "open" }).sort({ createdAt: -1 });
  res.json(jobs);
});

// a recruiter's own jobs with applicant counts
router.get("/mine", requireRole("recruiter"), async (req, res) => {
  const jobs = await Job.find({ recruiter: req.user.id }).sort({ createdAt: -1 }).lean();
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
        applicantCount: s?.applicantCount || 0,
        interviewedCount: s?.interviewedCount || 0,
      };
    })
  );
});

router.get("/:id", async (req, res) => {
  try {
    const job = await Job.findById(req.params.id);
    const owner = job && String(job.recruiter) === req.user.id;

    if (!job || (job.status !== "open" && !owner)) {
      return res.status(404).json({ error: "Not found" });
    }

    res.json(job);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

router.post("/", requireRole("recruiter"), async (req, res) => {
  try {
    const b = req.body;
    const title = b.title?.trim();
    const company = b.company?.trim();
    const description = b.description?.trim();

    if (!title || !company || !description) {
      return res
        .status(400)
        .json({ error: "Title, company and description are required" });
    }

    if (description.length < 30) {
      return res
        .status(400)
        .json({ error: "Add a fuller job description (at least 30 characters)" });
    }

    let skills = Array.isArray(b.skills)
      ? b.skills
      : String(b.skills || "").split(",");
    skills = skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 25);
    if (skills.length < 3) {
      return res
        .status(400)
        .json({ error: "Add at least 3 required skills" });
    }

    const rounds = Array.isArray(b.rounds)
      ? ROUNDS.filter((r) => b.rounds.includes(r))
      : ROUNDS;

    if (!rounds.length) {
      return res
        .status(400)
        .json({ error: "Pick at least one interview round" });
    }

    let minCgpa;
    if (b.minCgpa !== "" && b.minCgpa != null) {
      minCgpa = Number(b.minCgpa);

      if (Number.isNaN(minCgpa) || minCgpa < 0 || minCgpa > 10) {
        return res
          .status(400)
          .json({ error: "Minimum CGPA must be between 0 and 10" });
      }
    }

    const job = await Job.create({
      recruiter: req.user.id,
      title,
      company,
      location: b.location?.trim() || "Remote",
      jobType: JOB_TYPES.includes(b.jobType) ? b.jobType : "full-time",
      description,
      skills,
      minCgpa,
      experience: EXPERIENCES.includes(b.experience) ? b.experience : "fresher",
      interview: { rounds, mode: b.mode === "fixed" ? "fixed" : "dynamic" },
      atsCutoff: Math.min(100, Math.max(0, Number(b.atsCutoff) || 50)),
      showCandidateReport: b.showCandidateReport !== false,
    });

    res.json(job);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// open or close a job
router.patch("/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const job = await Job.findOne({
      _id: req.params.id,
      recruiter: req.user.id,
    });

    if (!job) return res.status(404).json({ error: "Not found" });

    if (["open", "closed"].includes(req.body.status)) {
      job.status = req.body.status;
    }

    await job.save();
    res.json(job);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

router.delete("/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const job = await Job.findOneAndDelete({
      _id: req.params.id,
      recruiter: req.user.id,
    });

    if (!job) return res.status(404).json({ error: "Not found" });

    await Application.deleteMany({ job: job._id });
    res.json({ deleted: true });
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

export default router;