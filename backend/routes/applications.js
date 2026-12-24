import { Router } from "express";
import multer from "multer";
import Application from "../models/Application.js";
import Job from "../models/Job.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { fileToText, analyzeResume } from "../services/resume.js";

const router = Router();
router.use(requireAuth);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const applyLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: "Too many resume submissions. Please wait a few minutes and try again.",
});

router.post("/apply/:jobId", requireRole("candidate"), applyLimit, upload.single("resume"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Attach your resume as a PDF or Word file" });
    const job = await Job.findById(req.params.jobId);
    if (!job || job.status !== "open") return res.status(404).json({ error: "Job not found or closed" });

    const existing = await Application.findOne({ job: job._id, candidate: req.user.id });
    if (existing && existing.status !== "resume_rejected")
      return res.status(409).json({ error: "You have already applied to this job" });

    const resumeText = await fileToText(req.file.buffer);

    // a rejected candidate may re-apply, but only with a different resume
    if (existing && existing.resumeText === resumeText)
      return res.status(409).json({
        error: "This is the same resume you already submitted. Update it and try again.",
      });

    const { extracted, match } = await analyzeResume({ resumeText, job });
    const passed = match.score >= job.atsCutoff && match.cgpaOk;

    const app = existing || new Application({ job: job._id, candidate: req.user.id });
    app.resumeText = resumeText;
    app.resumeFile = {
      data: req.file.buffer,
      mime: req.file.mimetype,
      name: req.file.originalname,
    };
    app.extracted = extracted;
    app.match = match;
    app.status = passed ? "eligible" : "resume_rejected";
    await app.save();

    res.json({
      id: app._id,
      passed,
      cutoff: job.atsCutoff,
      minCgpa: job.minCgpa,
      match,
      extracted: { cgpa: extracted.cgpa, skills: extracted.skills },
    });
  } catch (e) {
    res.status(e.message?.includes("PDF") ? 400 : 500).json({ error: e.message });
  }
});

// the candidate's own applications
router.get("/mine", requireRole("candidate"), async (req, res) => {
  const list = await Application.find({ candidate: req.user.id })
    .select("job status match.score interview createdAt")
    .populate("job", "title company")
    .sort({ createdAt: -1 });
  res.json(list);
});

// one application (used by the interview lobby)
router.get("/:id", requireRole("candidate"), async (req, res) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, candidate: req.user.id })
      .select("job status match.score interview")
      .populate("job", "title company location jobType interview");
    if (!app) return res.status(404).json({ error: "Not found" });
    res.json(app);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

export default router;