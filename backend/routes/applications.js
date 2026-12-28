import { Router } from "express";
import multer from "multer";
import Application from "../models/Application.js";
import Interview from "../models/Interview.js";
import Job from "../models/Job.js";
import User from "../models/User.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { fileToText, analyzeResume } from "../services/resume.js";
import { isEmailConfigured, sendEmail } from "../services/email.js";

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
    let fileBuffer = req.file?.buffer;
    let fileMime = req.file?.mimetype;
    let fileName = req.file?.originalname;

    if (!fileBuffer && req.body?.useSavedResume) {
      const user = await User.findById(req.user.id).select("+profile.savedResume.data");
      const saved = user?.profile?.savedResume;
      if (saved?.data?.length) {
        fileBuffer = saved.data;
        fileMime = saved.mime;
        fileName = saved.name;
      }
    }
    if (!fileBuffer) return res.status(400).json({ error: "Attach your resume as a PDF or Word file" });

    const job = await Job.findById(req.params.jobId);
    if (!job || job.status !== "open") return res.status(404).json({ error: "Job not found or closed" });

    const existing = await Application.findOne({ job: job._id, candidate: req.user.id });
    if (existing && existing.status !== "resume_rejected")
      return res.status(409).json({ error: "You have already applied to this job" });

    const resumeText = await fileToText(fileBuffer);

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
      data: fileBuffer,
      mime: fileMime,
      name: fileName,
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
    .populate("job", "title company showCandidateReport")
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

function summarizeInterview(interview) {
  if (!interview) return null;
  const qs = interview.questions || [];
  const answered = qs.filter((q) => q.transcript);
  const proctoring = interview.proctoring?.enabled
    ? {
        enabled: true,
        calibrated: Boolean(interview.proctoring.calibrated),
        riskScore: interview.proctoring.riskScore ?? 0,
        summary: interview.proctoring.summary || {},
        snapshotCount: interview.proctoring.snapshots?.length || 0,
      }
    : null;
  const live = interview.liveState
    ? {
        active: Boolean(interview.liveState.active),
        lastHeartbeatAt: interview.liveState.lastHeartbeatAt || null,
        currentQuestionIndex: interview.liveState.currentQuestionIndex || 0,
        totalQuestions: interview.liveState.totalQuestions || qs.length,
        currentRound: interview.liveState.currentRound || "",
        cameraOk: Boolean(interview.liveState.cameraOk),
        fullscreenOk: Boolean(interview.liveState.fullscreenOk),
      }
    : null;
  if (!answered.length) {
    return {
      _id: interview._id,
      status: interview.status,
      mode: interview.mode,
      createdAt: interview.createdAt,
      terminationReason: interview.terminationReason || "",
      answeredCount: 0,
      totalCount: qs.length,
      avgScore: null,
      avgConfidence: null,
      verdict: null,
      proctoring,
      liveState: live,
    };
  }
  const avgScore =
    answered.reduce(
      (sum, q) => sum + ((q.scores?.correctness || 0) + (q.scores?.clarity || 0) + (q.scores?.depth || 0)) / 3,
      0
    ) / answered.length;
  const avgConfidence =
    answered.reduce((sum, q) => sum + (q.analysis?.confidence || 0), 0) / answered.length;
  const verdict = avgScore >= 4 ? "Strong hire" : avgScore >= 3 ? "Lean hire" : "Not yet";
  return {
    _id: interview._id,
    status: interview.status,
    mode: interview.mode,
    createdAt: interview.createdAt,
    answeredCount: answered.length,
    totalCount: qs.length,
    avgScore: Number(avgScore.toFixed(2)),
    avgConfidence: Number(avgConfidence.toFixed(2)),
    verdict,
    terminationReason: interview.terminationReason || "",
    proctoring,
    liveState: live,
  };
}

function rankApplicants(list) {
  return [...list].sort((a, b) => {
    const scoreA = a.interviewSummary?.avgScore ?? -1;
    const scoreB = b.interviewSummary?.avgScore ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    const matchA = a.match?.score ?? -1;
    const matchB = b.match?.score ?? -1;
    if (matchB !== matchA) return matchB - matchA;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
}

async function loadJobApplicants(jobId, recruiterId) {
  const job = await Job.findOne({ _id: jobId, recruiter: recruiterId }).lean();
  if (!job) return null;
  const raw = await Application.find({ job: job._id })
    .select("-resumeText")
    .populate("candidate", "name email")
    .populate("interview", "status mode createdAt questions proctoring liveState terminationReason")
    .lean();

  const mapped = raw.map((a) => ({
    _id: a._id,
    candidate: a.candidate,
    status: a.status,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    resumeName: a.resumeFile?.name || "",
    extracted: a.extracted,
    match: a.match,
    recruiterNote: a.recruiterNote || "",
    interviewSummary: summarizeInterview(a.interview),
  }));

  const applicants = rankApplicants(mapped);
  const counts = {
    total: applicants.length,
    shortlisted: applicants.filter((a) => a.status === "shortlisted").length,
    interviewed: applicants.filter((a) => a.status === "interviewed").length,
    eligible: applicants.filter((a) => a.status === "eligible").length,
    resume_rejected: applicants.filter((a) => a.status === "resume_rejected").length,
    rejected: applicants.filter((a) => a.status === "rejected").length,
  };
  return { job, counts, applicants };
}

function csvCell(value) {
  let s = String(value ?? "");
  // Neutralize spreadsheet formula prefixes
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

// recruiter: ranked applicants list for a job
router.get("/job/:jobId", requireRole("recruiter"), async (req, res) => {
  try {
    const data = await loadJobApplicants(req.params.jobId, req.user.id);
    if (!data) return res.status(404).json({ error: "Job not found" });
    res.json(data);
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid job id" });
    res.status(500).json({ error: e.message });
  }
});

// recruiter: CSV export of ranked applicants
router.get("/job/:jobId/export", requireRole("recruiter"), async (req, res) => {
  try {
    const data = await loadJobApplicants(req.params.jobId, req.user.id);
    if (!data) return res.status(404).json({ error: "Job not found" });
    const header = [
      "Rank",
      "Name",
      "Account Email",
      "Resume Email",
      "Phone",
      "Status",
      "Verdict",
      "Interview Score (/5)",
      "Answered Questions",
      "Resume Match %",
      "Proctor Risk %",
      "CGPA",
      "Matched Skills",
      "Missing Skills",
      "Recruiter Note",
      "Applied At",
    ];
    const rows = data.applicants.map((a, idx) => [
      idx + 1,
      a.candidate?.name || "",
      a.candidate?.email || "",
      a.extracted?.email || "",
      a.extracted?.phone || "",
      a.status,
      a.interviewSummary?.verdict || "",
      a.interviewSummary?.avgScore != null ? a.interviewSummary.avgScore.toFixed(1) : "",
      a.interviewSummary
        ? `${a.interviewSummary.answeredCount}/${a.interviewSummary.totalCount}`
        : "",
      a.match?.score ?? "",
      a.interviewSummary?.proctoring?.riskScore ?? "",
      a.extracted?.cgpa ?? "",
      (a.match?.matchedSkills || []).join("; "),
      (a.match?.missingSkills || []).join("; "),
      a.recruiterNote || "",
      a.createdAt ? new Date(a.createdAt).toISOString() : "",
    ]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const slug = (data.job.title || "applicants").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}-applicants.csv"`);
    res.send(csv);
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid job id" });
    res.status(500).json({ error: e.message });
  }
});

function buildSkillCrossCheck(app) {
  const claimed = new Set([
    ...(app.match?.matchedSkills || []),
    ...(app.extracted?.skills || []),
  ]);
  const qs = (app.interview?.questions || []).filter((q) => q.transcript && q.round === "technical");
  if (!claimed.size || !qs.length) return [];

  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9+#]/g, "");
  const results = [];
  for (const skill of claimed) {
    const k = norm(skill);
    if (!k) continue;
    const hits = qs.filter(
      (q) => norm(q.topic).includes(k) || norm(q.text).includes(k)
    );
    if (!hits.length) continue;
    const avg =
      hits.reduce(
        (s, q) => s + ((q.scores?.correctness || 0) + (q.scores?.clarity || 0) + (q.scores?.depth || 0)) / 3,
        0
      ) / hits.length;
    results.push({
      skill,
      avgScore: Number(avg.toFixed(1)),
      questionsCount: hits.length,
      status: avg >= 3.5 ? "confirmed" : avg >= 2.5 ? "partial" : "weak",
    });
  }
  return results.slice(0, 12);
}

// recruiter: full applicant review (resume check + interview scorecard)
router.get("/review/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id)
      .select("-resumeText")
      .populate("job")
      .populate("candidate", "name email")
      .populate("interview")
      .lean();
    if (!app || !app.job || String(app.job.recruiter) !== req.user.id)
      return res.status(404).json({ error: "Application not found" });

    res.json({
      _id: app._id,
      status: app.status,
      emailConfigured: isEmailConfigured(),
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      job: {
        _id: app.job._id,
        title: app.job.title,
        company: app.job.company,
        atsCutoff: app.job.atsCutoff,
        minCgpa: app.job.minCgpa,
        skills: app.job.skills,
      },
      candidate: app.candidate,
      resumeFile: app.resumeFile ? { name: app.resumeFile.name, mime: app.resumeFile.mime } : null,
      extracted: app.extracted,
      match: app.match,
      skillCrossCheck: buildSkillCrossCheck(app),
      recruiterNote: app.recruiterNote || "",
      interview: app.interview,
      interviewSummary: summarizeInterview(app.interview),
    });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    res.status(500).json({ error: e.message });
  }
});

// recruiter: download/view original resume file (only job owner)
router.get("/review/:id/resume", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id)
      .select("+resumeFile.data resumeFile.mime resumeFile.name job")
      .populate("job", "recruiter");
    if (!app || !app.job || String(app.job.recruiter) !== req.user.id)
      return res.status(404).json({ error: "Application not found" });
    if (!app.resumeFile?.data?.length)
      return res.status(404).json({ error: "Resume file not found" });

    const safeName = String(app.resumeFile.name || "resume.pdf").replace(/["\r\n]/g, "_");
    res.setHeader("Content-Type", app.resumeFile.mime || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${safeName}"`);
    res.send(app.resumeFile.data);
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    res.status(500).json({ error: e.message });
  }
});

// recruiter: shortlist, reject, clear decision, or save private note
router.patch("/review/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id)
      .populate("job")
      .populate("candidate", "name email");
    if (!app || !app.job || String(app.job.recruiter) !== req.user.id)
      return res.status(404).json({ error: "Application not found" });

    const { status, recruiterNote, notifyCandidate } = req.body || {};
    if (status !== undefined) {
      if (status === "shortlisted" || status === "rejected") {
        app.status = status;
      } else if (status === "clear") {
        const interview = app.interview ? await Interview.findById(app.interview).select("status") : null;
        if (interview?.status === "completed") {
          app.status = "interviewed";
        } else {
          const passed =
            (app.match?.score ?? 0) >= (app.job.atsCutoff ?? 50) && app.match?.cgpaOk !== false;
          app.status = passed ? "eligible" : "resume_rejected";
        }
      } else {
        return res.status(400).json({ error: "Invalid status action" });
      }
    }

    if (recruiterNote !== undefined) {
      app.recruiterNote = String(recruiterNote).slice(0, 4000);
    }

    await app.save();

    let emailSent = false;
    if (notifyCandidate && (status === "shortlisted" || status === "rejected") && app.candidate?.email) {
      try {
        const subject =
          status === "shortlisted"
            ? `Update on your ${app.job.title} application at ${app.job.company}`
            : `Your ${app.job.title} application at ${app.job.company}`;
        const text =
          status === "shortlisted"
            ? `Hi ${app.candidate.name},\n\nGreat news! You have been shortlisted for ${app.job.title} at ${app.job.company}. The hiring team will follow up with next steps.\n\nBest,\n${app.job.company}`
            : `Hi ${app.candidate.name},\n\nThank you for interviewing for ${app.job.title} at ${app.job.company}. We are moving forward with other candidates for this round.\n\nBest,\n${app.job.company}`;
        const r = await sendEmail({ to: app.candidate.email, subject, text });
        emailSent = Boolean(r.sent);
      } catch {
        // Decision still saves cleanly even if email fails
      }
    }

    res.json({ _id: app._id, status: app.status, recruiterNote: app.recruiterNote, emailSent });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    res.status(500).json({ error: e.message });
  }
});

// recruiter: send custom email to candidate (or provide mailto fallback if unconfigured)
router.post("/review/:id/email", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id)
      .populate("job")
      .populate("candidate", "name email");
    if (!app || !app.job || String(app.job.recruiter) !== req.user.id)
      return res.status(404).json({ error: "Application not found" });

    const to = app.candidate?.email || app.extracted?.email;
    if (!to) return res.status(400).json({ error: "Candidate has no email on file" });

    const subject = String(req.body?.subject || "").trim().slice(0, 180);
    const message = String(req.body?.message || "").trim().slice(0, 4000);
    if (!subject || !message)
      return res.status(400).json({ error: "Subject and message are required" });

    const mailtoUrl = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
    if (!isEmailConfigured()) {
      return res.status(503).json({
        error: "Server email is not configured yet. Use your email client instead.",
        mailtoUrl,
      });
    }

    await sendEmail({ to, subject, text: message });
    res.json({ sent: true, to });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    res.status(500).json({ error: e.message });
  }
});

export default router;