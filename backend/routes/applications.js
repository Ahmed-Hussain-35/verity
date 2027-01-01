import { Router } from "express";
import multer from "multer";
import Application from "../models/Application.js";
import Interview from "../models/Interview.js";
import Job from "../models/Job.js";
import User from "../models/User.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { fileToText, analyzeResume, detectResumeMime } from "../services/resume.js";
import { isEmailConfigured, sendEmail } from "../services/email.js";
import { createTaskQueue } from "../services/queue.js";
import { deleteObject, getObjectBuffer, isObjectStorageConfigured, putObject } from "../services/storage.js";
import {
  auditLog,
  consumeDailyAiQuota,
  safeErrorMessage,
  sanitizeFilename,
} from "../utils/security.js";
import { inspectSebRequest } from "../utils/seb.js";

const router = Router();
router.use(requireAuth);
const enqueueApply = createTaskQueue({ concurrency: 4, maxQueued: 50 });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const applyLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: "Too many resume submissions. Please wait a few minutes and try again.",
});
const issueLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: "Too many issue reports. Please wait a few minutes.",
});
const emailLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many candidate emails sent recently. Please wait a few minutes.",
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
    const detectedMime = detectResumeMime(fileBuffer);
    if (!detectedMime) return res.status(400).json({ error: "Please upload a PDF or Word (.docx) file" });

    const job = await Job.findById(req.params.jobId);
    if (!job || job.status !== "open") return res.status(404).json({ error: "Job not found or closed" });
    if (job.deadline && new Date(job.deadline) < new Date()) {
      return res.status(410).json({ error: "The application deadline for this job has passed" });
    }

    const existing = await Application.findOne({ job: job._id, candidate: req.user.id });
    if (existing && existing.status !== "resume_rejected")
      return res.status(409).json({ error: "You have already applied to this job" });

    const { resumeText, extracted, match } = await enqueueApply(async () => {
      const text = await fileToText(fileBuffer);
      if (
        existing &&
        existing.resumeText === text &&
        ((existing.match?.score ?? 0) < job.atsCutoff || !existing.match?.cgpaOk)
      ) {
        const dupErr = new Error("This is the same resume you already submitted. Update it and try again.");
        dupErr.status = 409;
        throw dupErr;
      }
      await consumeDailyAiQuota(req.user.id, "llm");
      const analysis = await analyzeResume({ resumeText: text, job });
      return { resumeText: text, ...analysis };
    });
    const passed = match.score >= job.atsCutoff && match.cgpaOk;

    const cleanName = sanitizeFilename(fileName, "resume.pdf");
    let storageKey;
    if (isObjectStorageConfigured()) {
      const ext = detectedMime === "application/pdf" ? "pdf" : "docx";
      storageKey = `resumes/${job._id}/${req.user.id}.${ext}`;
      await putObject({ key: storageKey, buffer: fileBuffer, contentType: detectedMime });
    }

    const app = existing || new Application({ job: job._id, candidate: req.user.id });
    app.resumeText = resumeText;
    app.resumeFile = {
      ...(storageKey ? { storageKey, data: undefined } : { data: fileBuffer, storageKey: undefined }),
      mime: detectedMime,
      name: cleanName,
    };
    app.extracted = extracted;
    app.match = match;
    app.status = passed ? "eligible" : "resume_rejected";
    try {
      await app.save();
    } catch (saveErr) {
      if (storageKey) {
        await deleteObject(storageKey).catch(() => {});
      }
      if (saveErr?.code === 11000) {
        return res.status(409).json({ error: "You have already applied to this job" });
      }
      throw saveErr;
    }

    res.json({
      id: app._id,
      passed,
      cutoff: job.atsCutoff,
      minCgpa: job.minCgpa,
      match,
      extracted: { cgpa: extracted.cgpa, skills: extracted.skills },
    });
  } catch (e) {
    if (e.status === 429) return res.status(429).json({ error: e.message });
    if (e.message?.includes("PDF") || e.message?.includes("Word")) {
      return res.status(400).json({ error: e.message });
    }
    console.error("Apply error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not process application.") });
  }
});

// the candidate's own applications
router.get("/mine", requireRole("candidate"), async (req, res) => {
  const list = await Application.find({ candidate: req.user.id })
    .select(
      "job status match.score interview retakeCount retakeRequest decision.decidedAt decision.candidateMessage decision.contactEmail decision.seenByCandidate createdAt updatedAt"
    )
    .populate("job", "title company companyVerified companyDomain showCandidateReport location jobType status deadline")
    .populate("interview", "status questions terminationReason")
    .sort({ createdAt: -1 })
    .lean();

  res.json(
    list.map((a) => {
      const iv = a.interview;
      const qs = iv?.questions || [];
      const answeredCount = qs.filter((q) => q.transcript && q.transcript !== "__scoring__").length;
      return {
        ...a,
        interview: iv ? iv._id : null,
        interviewProgress: iv
          ? {
              status: iv.status,
              answeredCount,
              totalCount: qs.length,
              terminationReason: iv.terminationReason || "",
            }
          : null,
      };
    })
  );
});

const MAX_RETAKES = 3; // 1 initial attempt + up to 3 retakes = 4 total attempts

// candidate: report a technical issue and automatically unlock an early-crash retake (or send a retake request)
router.post("/:id/report-issue", requireRole("candidate"), issueLimit, async (req, res) => {
  try {
    const reason = String(req.body?.reason || "").trim().slice(0, 600);
    if (reason.length < 10) {
      return res.status(400).json({ error: "Please briefly describe the technical issue (at least 10 characters)." });
    }

    const app = await Application.findOne({ _id: req.params.id, candidate: req.user.id }).populate("job");
    if (!app) return res.status(404).json({ error: "Application not found" });
    if (app.status === "shortlisted" || app.status === "rejected" || app.status === "resume_rejected") {
      return res.status(409).json({ error: "This application is already finalized and cannot be retaken." });
    }
    if (!app.job || app.job.status !== "open" || (app.job.deadline && new Date(app.job.deadline) < new Date())) {
      return res.status(409).json({ error: "This job is closed or past its application deadline." });
    }
    if (!app.interview) {
      return res.status(400).json({ error: "Start your first interview attempt before reporting a mid-interview issue." });
    }
    if (app.retakeRequest?.pending) {
      return res.status(409).json({ error: "Your retake request is already pending recruiter review." });
    }
    if ((app.retakeCount || 0) >= MAX_RETAKES) {
      return res.status(400).json({ error: `Maximum retake limit reached (${MAX_RETAKES + 1} total attempts used).` });
    }

    const iv = await Interview.findById(app.interview).select("questions status terminationReason proctoring.events");
    if (!iv) return res.status(404).json({ error: "Interview record not found" });

    const qs = iv.questions || [];
    const answeredCount = qs.filter((q) => q.transcript && q.transcript !== "__scoring__").length;
    const totalCount = qs.length;

    // Only pre-Q1 drops (0 answered) backed by an actual server-logged camera_lost event or pre-start state unlock automatically;
    // client-supplied termination reasons never bypass recruiter review.
    const hasServerCameraLost = (iv.proctoring?.events || []).some((ev) => ev.type === "camera_lost");
    const canAutoApprove =
      iv.terminationReason !== "violation_limit" &&
      answeredCount === 0 &&
      (hasServerCameraLost || iv.status === "created");

    if (canAutoApprove) {
      const archived = {
        interview: iv._id,
        reason,
        answeredCount,
        totalCount,
        archivedAt: new Date(),
      };
      const updated = await Application.findOneAndUpdate(
        { _id: app._id, interview: iv._id, retakeCount: { $lt: MAX_RETAKES } },
        {
          $push: { previousInterviews: archived },
          $inc: { retakeCount: 1 },
          $unset: { interview: 1 },
          $set: {
            status: "eligible",
            retakeRequest: { pending: false, reason, requestedAt: new Date(), declinedReason: "" },
          },
        },
        { new: true }
      );
      if (!updated) return res.status(409).json({ error: "Retake already processed or limit reached." });
      if (iv.status !== "completed") {
        await Interview.updateOne(
          { _id: iv._id },
          { $set: { status: "completed", "liveState.active": false, terminationReason: "tech_issue" } }
        );
      }
      auditLog("application.retake_auto_approved", { userId: req.user.id, role: "candidate", ip: req.ip, detail: app._id });
      return res.json({
        autoApproved: true,
        retakeCount: updated.retakeCount,
        remainingRetakes: MAX_RETAKES - updated.retakeCount,
        message: `Retake #${updated.retakeCount} unlocked! You can start a fresh session from your dashboard.`,
      });
    }

    app.retakeRequest = {
      pending: true,
      reason,
      requestedAt: new Date(),
      declinedReason: "",
    };
    await app.save();
    auditLog("application.retake_requested", { userId: req.user.id, role: "candidate", ip: req.ip, detail: app._id });
    return res.json({
      autoApproved: false,
      retakeCount: app.retakeCount || 0,
      remainingRetakes: MAX_RETAKES - (app.retakeCount || 0),
      message: "Technical issue report sent to the recruiter for retake approval.",
    });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid id" });
    console.error("Report issue error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not submit issue report.") });
  }
});

// lightweight unread decision count for topbar alert pill
router.get("/unread-count", requireRole("candidate"), async (req, res) => {
  const list = await Application.find({
    candidate: req.user.id,
    "decision.seenByCandidate": false,
    $or: [
      { status: { $in: ["shortlisted", "rejected"] } },
      { status: "eligible", retakeCount: { $gt: 0 } },
    ],
  })
    .select("status job retakeCount decision.decidedAt")
    .populate("job", "title company")
    .sort({ "decision.decidedAt": -1, updatedAt: -1 })
    .limit(10)
    .lean();
  res.json({ count: list.length, items: list });
});

// mark decision notifications as read
router.post("/mine/mark-seen", requireRole("candidate"), async (req, res) => {
  try {
    const appId = req.body?.applicationId;
    const filter = { candidate: req.user.id };
    if (appId) filter._id = String(appId);
    await Application.updateMany(filter, { $set: { "decision.seenByCandidate": true } });
    res.json({ ok: true });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    res.status(500).json({ error: "Could not mark updates as read." });
  }
});

// one application (used by the interview lobby)
router.get("/:id", requireRole("candidate"), async (req, res) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, candidate: req.user.id })
      .select("job status match.score interview")
      .populate("job", "title company location jobType status deadline interview sebRequired");
    if (!app) return res.status(404).json({ error: "Not found" });
    const out = app.toObject();
    out.sebRequired = Boolean(app.job?.sebRequired);
    out.sebDetected = inspectSebRequest(req, app.job).isSeb;
    res.json(out);
  } catch {
    res.status(400).json({ error: "Invalid id" });
  }
});

function summarizeInterview(interview) {
  if (!interview) return null;
  const qs = interview.questions || [];
  const answered = qs.filter((q) => q.transcript && q.transcript !== "__scoring__");
  const proctoring = interview.proctoring?.enabled
    ? {
        enabled: true,
        calibrated: Boolean(interview.proctoring.calibrated),
        riskScore: interview.proctoring.riskScore ?? 0,
        summary: interview.proctoring.summary || {},
        snapshotCount: interview.proctoring.snapshots?.length || 0,
      }
    : null;
  const lastHb = interview.liveState?.lastHeartbeatAt
    ? new Date(interview.liveState.lastHeartbeatAt).getTime()
    : 0;
  const freshHeartbeat = lastHb > 0 && Date.now() - lastHb < 35000;
  const live = interview.liveState
    ? {
        active: Boolean(interview.liveState.active && interview.status !== "completed" && freshHeartbeat),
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
      completionPct: 0,
      avgScore: null,
      weightedScore: null,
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
  const completionRate = qs.length ? answered.length / qs.length : 1;
  const weightedScore = avgScore * (0.35 + 0.65 * completionRate);
  const incomplete = qs.length > 0 && answered.length < Math.ceil(qs.length * 0.5);
  const verdict = incomplete
    ? "Incomplete"
    : avgScore >= 4
    ? "Strong hire"
    : avgScore >= 3
    ? "Lean hire"
    : "Not yet";
  return {
    _id: interview._id,
    status: interview.status,
    mode: interview.mode,
    createdAt: interview.createdAt,
    answeredCount: answered.length,
    totalCount: qs.length,
    completionPct: Math.round(completionRate * 100),
    avgScore: Number(avgScore.toFixed(2)),
    weightedScore: Number(weightedScore.toFixed(2)),
    avgConfidence: Number(avgConfidence.toFixed(2)),
    verdict,
    terminationReason: interview.terminationReason || "",
    proctoring,
    liveState: live,
  };
}

function rankApplicants(list) {
  return [...list].sort((a, b) => {
    const wA = a.interviewSummary?.weightedScore ?? -1;
    const wB = b.interviewSummary?.weightedScore ?? -1;
    if (wB !== wA) return wB - wA;
    const scoreA = a.interviewSummary?.avgScore ?? -1;
    const scoreB = b.interviewSummary?.avgScore ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    const matchA = a.match?.score ?? -1;
    const matchB = b.match?.score ?? -1;
    if (matchB !== matchA) return matchB - matchA;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
}

const isJobManager = (job, userId) =>
  Boolean(
    job &&
      (String(job.recruiter) === userId ||
        (job.collaborators || []).some((c) => String(c) === userId))
  );

// candidate: withdraw an unstarted or resume-rejected application (blocked once an interview has been created to prevent question farming)
router.delete("/:id", requireRole("candidate"), async (req, res) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, candidate: req.user.id });
    if (!app) return res.status(404).json({ error: "Application not found" });
    if (!["eligible", "resume_rejected"].includes(app.status)) {
      return res.status(409).json({
        error: "You cannot withdraw after completing or receiving a decision on the interview.",
      });
    }
    if (app.interview || (app.retakeCount || 0) > 0) {
      return res.status(409).json({
        error: "Your interview session has already been initialized — ask the recruiter for a retake instead of withdrawing.",
      });
    }
    if (app.resumeFile?.storageKey) {
      await deleteObject(app.resumeFile.storageKey);
    }
    await Application.deleteOne({ _id: app._id });
    res.json({ withdrawn: true });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    console.error("Withdraw error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not withdraw application.") });
  }
});

async function loadJobApplicants(jobId, recruiterId) {
  const job = await Job.findOne({
    _id: jobId,
    $or: [{ recruiter: recruiterId }, { collaborators: recruiterId }],
  }).lean();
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
    console.error("Export applicants error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not export applicants.") });
  }
});

// recruiter: bulk shortlist or reject selected applicants (off-campus / high-volume triage)
router.post("/job/:jobId/bulk-decision", requireRole("recruiter"), async (req, res) => {
  try {
    const { applicationIds, status, candidateMessage, notifyCandidate } = req.body || {};
    if (!["shortlisted", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Bulk status must be shortlisted or rejected" });
    }
    const ids = Array.isArray(applicationIds) ? [...new Set(applicationIds)].slice(0, 100) : [];
    if (!ids.length) return res.status(400).json({ error: "Select at least one applicant" });

    const job = await Job.findOne({
      _id: req.params.jobId,
      $or: [{ recruiter: req.user.id }, { collaborators: req.user.id }],
    });
    if (!job) return res.status(404).json({ error: "Job not found" });

    const recruiterDoc = await User.findById(req.user.id).select("email").lean();
    const recruiterEmail = recruiterDoc?.email || "";
    const msg =
      candidateMessage !== undefined && String(candidateMessage).trim()
        ? String(candidateMessage).trim().slice(0, 1500)
        : status === "shortlisted"
        ? `Congratulations! You have passed to the next hiring round for ${job.title} at ${job.company}. Our team will follow up shortly.`
        : `Thank you for interviewing for ${job.title} at ${job.company}. We are moving forward with other candidates for this round.`;

    const apps = await Application.find({ _id: { $in: ids }, job: job._id }).populate("candidate", "name email");
    let updatedCount = 0;
    let emailSentCount = 0;

    for (const app of apps) {
      if (!app.decision) app.decision = {};
      if (!Array.isArray(app.decision.history)) app.decision.history = [];
      app.status = status;
      app.decision.decidedAt = new Date();
      app.decision.notifiedAt = new Date();
      app.decision.seenByCandidate = false;
      app.decision.candidateMessage = msg;
      app.decision.contactEmail = status === "shortlisted" ? recruiterEmail : "";
      app.decision.history.push({ status, note: `Bulk ${status}: ${msg.slice(0, 240)}`, at: new Date() });
      await app.save();
      updatedCount += 1;

      const to = app.candidate?.email || app.extracted?.email;
      if (notifyCandidate && to) {
        try {
          const subject =
            status === "shortlisted"
              ? `Next round: ${job.title} at ${job.company}`
              : `Update on your ${job.title} application at ${job.company}`;
          const replyLine = status === "shortlisted" && recruiterEmail ? `\n\nReply / Contact: ${recruiterEmail}` : "";
          const r = await sendEmail({
            to,
            subject,
            text: `Hi ${app.candidate?.name || "Candidate"},\n\n${msg}${replyLine}\n\nBest,\n${job.company}`,
          });
          if (r.sent) emailSentCount += 1;
        } catch {}
      }
    }

    auditLog("application.bulk_decision", { userId: req.user.id, role: "recruiter", ip: req.ip, detail: `${status}:${updatedCount}` });
    res.json({ updatedCount, emailSentCount });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid job id" });
    console.error("Bulk decision error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not update applicants.") });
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
    console.error("Export applicants error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not export applicants.") });
  }
});

function buildSkillCrossCheck(app) {
  const claimed = new Set([
    ...(app.match?.matchedSkills || []),
    ...(app.extracted?.skills || []),
  ]);
  const qs = (app.interview?.questions || []).filter(
    (q) => q.transcript && q.transcript !== "__scoring__" && q.round === "technical"
  );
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
      .populate("candidate", "name email profile.headline profile.location profile.links")
      .populate("interview")
      .lean();
    if (!app || !isJobManager(app.job, req.user.id))
      return res.status(404).json({ error: "Application not found" });

    const recruiterDoc = await User.findById(req.user.id).select("email").lean();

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
      recruiterEmail: recruiterDoc?.email || "",
      resumeFile: app.resumeFile ? { name: app.resumeFile.name, mime: app.resumeFile.mime } : null,
      extracted: app.extracted,
      match: app.match,
      skillCrossCheck: buildSkillCrossCheck(app),
      recruiterNote: app.recruiterNote || "",
      teamFeedback: app.teamFeedback || [],
      retakeCount: app.retakeCount || 0,
      maxRetakes: MAX_RETAKES,
      previousInterviews: app.previousInterviews || [],
      retakeRequest: app.retakeRequest || { pending: false },
      decision: {
        decidedAt: app.decision?.decidedAt || null,
        notifiedAt: app.decision?.notifiedAt || null,
        candidateMessage: app.decision?.candidateMessage || "",
        contactEmail: app.decision?.contactEmail || "",
        seenByCandidate: app.decision?.seenByCandidate ?? true,
        history: app.decision?.history || [],
      },
      interview: app.interview,
      interviewSummary: summarizeInterview(app.interview),
    });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    console.error("Review applicant error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not load application review.") });
  }
});

// recruiter: download/view original resume file (only job owner)
router.get("/review/:id/resume", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id)
      .select("+resumeFile.data resumeFile.storageKey resumeFile.mime resumeFile.name job")
      .populate("job", "recruiter collaborators");
    if (!app || !isJobManager(app.job, req.user.id))
      return res.status(404).json({ error: "Application not found" });

    let fileBuf = app.resumeFile?.data;
    if ((!fileBuf || !fileBuf.length) && app.resumeFile?.storageKey) {
      fileBuf = await getObjectBuffer(app.resumeFile.storageKey);
    }
    if (!fileBuf?.length)
      return res.status(404).json({ error: "Resume file not found" });

    const safeName = sanitizeFilename(app.resumeFile.name, "resume.pdf");
    const safeMime = detectResumeMime(fileBuf) || "application/octet-stream";
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", safeMime);
    res.setHeader(
      "Content-Disposition",
      `${safeMime === "application/pdf" ? "inline" : "attachment"}; filename="${safeName}"`
    );
    res.send(fileBuf);
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    console.error("Resume download error:", e.message);
    res.status(e.status || 500).json({ error: safeErrorMessage(e, "Could not load resume file.") });
  }
});

// recruiter: shortlist, reject, clear decision, or save private note
router.patch("/review/:id", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id)
      .populate("job")
      .populate("candidate", "name email profile.headline profile.location profile.links");
    if (!app || !isJobManager(app.job, req.user.id))
      return res.status(404).json({ error: "Application not found" });

    const recruiterDoc = await User.findById(req.user.id).select("email").lean();
    const recruiterEmail = recruiterDoc?.email || "";
    const { status, recruiterNote, notifyCandidate, candidateMessage, contactEmail, reason } = req.body || {};
    if (status !== undefined) {
      if (!app.decision) app.decision = {};
      if (!Array.isArray(app.decision.history)) app.decision.history = [];
      if (status === "shortlisted" || status === "rejected") {
        app.status = status;
        app.decision.decidedAt = new Date();
        app.decision.notifiedAt = new Date();
        app.decision.seenByCandidate = false;
        if (candidateMessage !== undefined) {
          app.decision.candidateMessage = String(candidateMessage).trim().slice(0, 1500);
        } else {
          app.decision.candidateMessage =
            status === "shortlisted"
              ? `Congratulations! You have passed to the next hiring round for ${app.job.title} at ${app.job.company}. Our team will follow up shortly.`
              : `Thank you for interviewing for ${app.job.title} at ${app.job.company}. We are moving forward with other candidates at this stage.`;
        }
        if (contactEmail !== undefined) {
          app.decision.contactEmail = String(contactEmail).trim().slice(0, 180);
        } else if (status === "shortlisted") {
          app.decision.contactEmail = recruiterEmail;
        } else {
          app.decision.contactEmail = "";
        }
        app.decision.history.push({
          status,
          note: app.decision.candidateMessage.slice(0, 300),
          at: new Date(),
        });
      } else if (status === "clear") {
        const interview = app.interview ? await Interview.findById(app.interview).select("status") : null;
        if (interview?.status === "completed") {
          app.status = "interviewed";
        } else {
          const passed =
            (app.match?.score ?? 0) >= (app.job.atsCutoff ?? 50) && app.match?.cgpaOk !== false;
          app.status = passed ? "eligible" : "resume_rejected";
        }
        app.decision.candidateMessage = "";
        app.decision.contactEmail = "";
        app.decision.seenByCandidate = true;
        app.decision.history.push({
          status: "reopened",
          note: String(reason || "Review reopened by recruiter").trim().slice(0, 300),
          at: new Date(),
        });
      } else {
        return res.status(400).json({ error: "Invalid status action" });
      }
    }

    if (recruiterNote !== undefined) {
      app.recruiterNote = String(recruiterNote).slice(0, 4000);
    }

    await app.save();

    let emailSent = false;
    let emailError = "";
    const recipientEmail = app.candidate?.email || app.extracted?.email;
    if (notifyCandidate && (status === "shortlisted" || status === "rejected") && recipientEmail) {
      try {
        const subject =
          status === "shortlisted"
            ? `Shortlisted: ${app.job.title} at ${app.job.company}`
            : `Update on your ${app.job.title} application at ${app.job.company}`;
        const replyLine =
          status === "shortlisted" && app.decision?.contactEmail
            ? `\n\nReply / Contact: ${app.decision.contactEmail}`
            : "";
        const text = `Hi ${app.candidate?.name || "Candidate"},\n\n${app.decision?.candidateMessage || ""}${replyLine}\n\nBest,\n${app.job.company}`;
        const r = await sendEmail({ to: recipientEmail, subject, text });
        emailSent = Boolean(r.sent);
      } catch (mailErr) {
        console.error("Decision email error:", mailErr.message);
        emailError = "Email delivery failed";
      }
    }

    if (status !== undefined) {
      auditLog("application.decision", { userId: req.user.id, role: "recruiter", ip: req.ip, detail: `${status}:${app._id}` });
    }
    res.json({
      _id: app._id,
      status: app.status,
      recruiterNote: app.recruiterNote,
      decision: app.decision,
      emailSent,
      emailError,
    });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    console.error("Update application error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not update application.") });
  }
});

// recruiter / hiring collaborator: add structured team feedback note + rating
router.post("/review/:id/team-feedback", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id).populate("job");
    if (!app || !isJobManager(app.job, req.user.id))
      return res.status(404).json({ error: "Application not found" });

    const comment = String(req.body?.comment || "").trim().slice(0, 1000);
    const ratingNum = Number(req.body?.rating);
    const rating = Number.isFinite(ratingNum) ? Math.min(5, Math.max(1, Math.round(ratingNum))) : 3;
    if (!comment) return res.status(400).json({ error: "Feedback comment is required" });

    const reviewer = await User.findById(req.user.id).select("name email").lean();
    const entry = {
      authorId: req.user.id,
      authorName: reviewer?.name || req.user.name || "Recruiter",
      authorEmail: reviewer?.email || "",
      rating,
      comment,
      createdAt: new Date(),
    };
    const updated = await Application.findByIdAndUpdate(
      app._id,
      { $push: { teamFeedback: { $each: [entry], $slice: -50 } } },
      { new: true }
    ).select("teamFeedback");

    auditLog("application.team_feedback", { userId: req.user.id, role: "recruiter", ip: req.ip, detail: app._id });
    res.json({ teamFeedback: updated?.teamFeedback || [] });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    res.status(500).json({ error: safeErrorMessage(e, "Could not add panel feedback.") });
  }
});

// recruiter: send custom email to candidate (or provide mailto fallback if unconfigured)
router.post("/review/:id/email", requireRole("recruiter"), emailLimit, async (req, res) => {
  try {
    const app = await Application.findById(req.params.id)
      .populate("job")
      .populate("candidate", "name email profile.headline profile.location profile.links");
    if (!app || !isJobManager(app.job, req.user.id))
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

    try {
      await sendEmail({ to, subject, text: message });
      auditLog("application.custom_email_sent", { userId: req.user.id, role: "recruiter", ip: req.ip, detail: app._id });
      res.json({ sent: true, to });
    } catch (mailErr) {
      console.error("Custom email error:", mailErr.message);
      return res.status(502).json({
        error: "Could not send via email server right now. Use your email client instead.",
        mailtoUrl,
      });
    }
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    console.error("Custom email route error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not send email.") });
  }
});

// recruiter: grant a candidate retake (up to 3 retakes / 4 total attempts)
router.post("/review/:id/grant-retake", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id).populate("job").populate("candidate", "name email");
    if (!app || !isJobManager(app.job, req.user.id))
      return res.status(404).json({ error: "Application not found" });
    if (["shortlisted", "rejected", "resume_rejected"].includes(app.status))
      return res.status(409).json({ error: "Reopen or review the application before granting a retake." });
    if (app.job.status !== "open" || (app.job.deadline && new Date(app.job.deadline) < new Date()))
      return res.status(409).json({ error: "Job is closed or past deadline; reopen or extend it before granting a retake." });
    if ((app.retakeCount || 0) >= MAX_RETAKES)
      return res.status(400).json({ error: `Maximum retake limit reached (${MAX_RETAKES + 1} attempts max).` });
    if (!app.interview)
      return res.status(400).json({ error: "Candidate already has a pending eligible interview attempt." });

    const iv = await Interview.findById(app.interview);
    let answeredCount = 0;
    let totalCount = 0;
    if (iv) {
      const qs = iv.questions || [];
      answeredCount = qs.filter((q) => q.transcript && q.transcript !== "__scoring__").length;
      totalCount = qs.length;
    }

    const archived = {
      interview: app.interview,
      reason: String(req.body?.reason || app.retakeRequest?.reason || "Approved by recruiter").slice(0, 300),
      answeredCount,
      totalCount,
      archivedAt: new Date(),
    };
    const nextAttempt = (app.retakeCount || 0) + 2;
    const updated = await Application.findOneAndUpdate(
      { _id: app._id, interview: app.interview, retakeCount: { $lt: MAX_RETAKES } },
      {
        $push: { previousInterviews: archived },
        $inc: { retakeCount: 1 },
        $unset: { interview: 1 },
        $set: {
          status: "eligible",
          retakeRequest: {
            pending: false,
            reason: app.retakeRequest?.reason || "",
            requestedAt: app.retakeRequest?.requestedAt,
            declinedReason: "",
          },
          "decision.seenByCandidate": false,
          "decision.candidateMessage": `A retake (Attempt #${nextAttempt}) has been approved for ${app.job.title}. Open your workspace to start when ready.`,
        },
      },
      { new: true }
    );
    if (!updated)
      return res.status(409).json({ error: "Retake already processed or limit reached." });

    if (iv && iv.status !== "completed") {
      await Interview.updateOne({ _id: iv._id }, { $set: { status: "completed", "liveState.active": false } });
    }

    auditLog("application.retake_granted", { userId: req.user.id, role: "recruiter", ip: req.ip, detail: app._id });
    res.json({
      status: updated.status,
      retakeCount: updated.retakeCount,
      maxRetakes: MAX_RETAKES,
      previousInterviews: updated.previousInterviews,
      retakeRequest: updated.retakeRequest,
    });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    console.error("Grant retake error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not grant retake.") });
  }
});

// recruiter: decline a pending retake request
router.post("/review/:id/decline-retake", requireRole("recruiter"), async (req, res) => {
  try {
    const app = await Application.findById(req.params.id).populate("job");
    if (!app || !isJobManager(app.job, req.user.id))
      return res.status(404).json({ error: "Application not found" });
    app.retakeRequest = {
      pending: false,
      reason: app.retakeRequest?.reason || "",
      requestedAt: app.retakeRequest?.requestedAt,
      declinedReason: String(req.body?.reason || "Retake request declined by recruiter").slice(0, 300),
    };
    await app.save();
    auditLog("application.retake_declined", { userId: req.user.id, role: "recruiter", ip: req.ip, detail: app._id });
    res.json({ retakeRequest: app.retakeRequest });
  } catch (e) {
    if (e.name === "CastError") return res.status(400).json({ error: "Invalid application id" });
    console.error("Decline retake error:", e.message);
    res.status(500).json({ error: safeErrorMessage(e, "Could not decline retake.") });
  }
});

export default router;