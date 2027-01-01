import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fetchBlob } from "../api";
import { useUI } from "../UIContext";
import Topbar from "../components/Topbar";
import ScoreRing from "../components/ScoreRing";
import SlidingTabs from "../components/SlidingTabs";
import { buildZipBlob, dataUrlToBytes } from "../utils/zip";

const ROUND_LABEL = {
  hr: "HR round",
  technical: "Technical round",
  behavioral: "Behavioral round",
};

const STATUS_META = {
  shortlisted: { label: "Shortlisted", cls: "ok" },
  interviewed: { label: "Interviewed", cls: "accent" },
  eligible: { label: "Eligible", cls: "" },
  resume_rejected: { label: "Resume did not match", cls: "warn" },
  rejected: { label: "Rejected", cls: "warn" },
};

const VERDICT_CLS = {
  "Strong hire": "ok",
  "Lean hire": "accent",
  "Not yet": "warn",
  Incomplete: "warn",
};

const safeHref = (u) => (typeof u === "string" && /^https?:\/\//i.test(u.trim()) ? u.trim() : "");
const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const scoreOf = (q) =>
  ((q.scores?.correctness || 0) + (q.scores?.clarity || 0) + (q.scores?.depth || 0)) / 3;

export default function ApplicantDetail() {
  const { id } = useParams();
  const { toast, confirm, promptModal } = useUI();

  const [tab, setTab] = useState("overview"); // overview | scorecard | integrity | contact
  const [app, setApp] = useState(null);
  const [note, setNote] = useState("");
  const [panelComment, setPanelComment] = useState("");
  const [panelRating, setPanelRating] = useState(4);
  const [panelBusy, setPanelBusy] = useState(false);
  const [decisionModal, setDecisionModal] = useState(null);
  const [emailForm, setEmailForm] = useState({ subject: "", message: "" });
  const [mailtoFallback, setMailtoFallback] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumePreview, setResumePreview] = useState(null);
  const [zoomPhoto, setZoomPhoto] = useState(null);
  const [error, setError] = useState("");
  const noteDirtyRef = useRef(false);
  const emailDirtyRef = useRef(false);

  useEffect(() => {
    let active = true;
    setApp(null);
    setNote("");
    setEmailForm({ subject: "", message: "" });
    setMailtoFallback("");
    setError("");
    noteDirtyRef.current = false;
    emailDirtyRef.current = false;
    const loadReview = () =>
      api(`/api/applications/review/${id}`)
        .then((d) => {
          if (!active) return;
          setApp(d);
          if (!noteDirtyRef.current) setNote(d.recruiterNote || "");
          if (!emailDirtyRef.current) {
            setEmailForm({
              subject: `Regarding your ${d.job.title} application at ${d.job.company}`,
              message: `Hi ${d.candidate?.name || ""},\n\nThank you for interviewing for ${d.job.title} at ${d.job.company}.\n\nBest regards,\n${d.job.company}`,
            });
          }
        })
        .catch((e) => active && setError(e.message));
    loadReview();
    const timer = setInterval(loadReview, 6000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id]);

  useEffect(() => {
    return () => {
      if (resumePreview?.url) URL.revokeObjectURL(resumePreview.url);
    };
  }, [resumePreview]);

  function openDecisionModal(status) {
    if (!app) return;
    if (status === "shortlisted") {
      setDecisionModal({
        status: "shortlisted",
        candidateMessage: `Congratulations! You have passed to the next hiring round for ${app.job.title} at ${app.job.company}. Our team will follow up shortly.`,
        contactEmail: app.decision?.contactEmail || app.recruiterEmail || "",
        sendEmail: Boolean(app.emailConfigured),
      });
      return;
    }
    setDecisionModal({
      status: "rejected",
      candidateMessage: `Thank you for interviewing for ${app.job.title} at ${app.job.company}. We are moving forward with other candidates for this round.`,
      contactEmail: "",
      sendEmail: Boolean(app.emailConfigured),
    });
  }

  async function submitDecision(e) {
    e?.preventDefault();
    if (!decisionModal) return;
    setError("");
    setBusy(true);
    try {
      const updated = await api(`/api/applications/review/${id}`, {
        method: "PATCH",
        body: {
          status: decisionModal.status,
          candidateMessage: decisionModal.candidateMessage,
          contactEmail: decisionModal.contactEmail,
          notifyCandidate: decisionModal.sendEmail,
        },
      });
      setApp((prev) => ({ ...prev, status: updated.status, decision: updated.decision }));
      setDecisionModal(null);
      if (decisionModal.sendEmail && !updated.emailSent) {
        toast(
          updated.emailError
            ? `Decision saved in Verity, but email failed (${updated.emailError}). You can send via Email / Contact.`
            : "Decision saved in Verity, but automatic email did not send.",
          "error"
        );
      } else {
        toast(
          updated.emailSent
            ? `Decision updated to ${STATUS_META[updated.status]?.label || updated.status} & email sent`
            : `Decision published to candidate's Verity dashboard (${STATUS_META[updated.status]?.label || updated.status})`,
          "ok"
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function reopenDecision() {
    const ok = await confirm({
      title: "Reopen review for this candidate?",
      message:
        "This candidate already sees your current decision in their Verity dashboard. Reopening review will change their status back to Interviewed and clear the decision banner.",
      confirmText: "Reopen review",
    });
    if (!ok) return;
    setError("");
    setBusy(true);
    try {
      const updated = await api(`/api/applications/review/${id}`, {
        method: "PATCH",
        body: { status: "clear" },
      });
      setApp((prev) => ({ ...prev, status: updated.status, decision: updated.decision }));
      toast("Review reopened — status returned to Interviewed", "ok");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function copyCandidateEmail(email) {
    if (!email) return;
    navigator.clipboard?.writeText(email).then(
      () => toast("Candidate email copied", "ok"),
      () => toast(email, "ok")
    );
  }

  async function grantRetake() {
    const remaining = Math.max(0, (app?.maxRetakes ?? 3) - (app?.retakeCount || 0));
    if (!remaining) {
      toast("Maximum retake limit reached for this candidate.", "error");
      return;
    }
    const ok = await confirm({
      title: `Allow interview retake (Attempt #${(app?.retakeCount || 0) + 2})?`,
      message:
        "This archives the current interview session in the candidate's audit trail and resets their status so they can start a fresh interview attempt.",
      confirmText: "Grant retake",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const updated = await api(`/api/applications/review/${id}/grant-retake`, { method: "POST" });
      setApp((prev) => ({
        ...prev,
        status: updated.status,
        retakeCount: updated.retakeCount,
        previousInterviews: updated.previousInterviews,
        retakeRequest: updated.retakeRequest,
        interview: null,
        interviewSummary: null,
      }));
      toast(`Retake granted (${(updated.maxRetakes ?? 3) - updated.retakeCount} retakes remaining)`, "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function declineRetake() {
    const reason = await promptModal({
      title: "Decline retake request",
      message: "Optional reason shown to candidate or kept in request state:",
      placeholder: "e.g. Integrity policy violation / sufficient evidence recorded",
      confirmText: "Decline request",
    });
    if (reason === null) return;
    setBusy(true);
    try {
      const updated = await api(`/api/applications/review/${id}/decline-retake`, {
        method: "POST",
        body: { reason },
      });
      setApp((prev) => ({ ...prev, retakeRequest: updated.retakeRequest }));
      toast("Retake request declined", "info");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveNote(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const updated = await api(`/api/applications/review/${id}`, {
        method: "PATCH",
        body: { recruiterNote: note },
      });
      setApp((prev) => ({ ...prev, recruiterNote: updated.recruiterNote }));
      noteDirtyRef.current = false;
      toast("Private note saved", "ok");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendCustomEmail(e) {
    e.preventDefault();
    setEmailBusy(true);
    setMailtoFallback("");
    try {
      await api(`/api/applications/review/${id}/email`, {
        method: "POST",
        body: emailForm,
      });
      toast("Email sent to candidate", "ok");
    } catch (err) {
      if (err.data?.mailtoUrl) {
        setMailtoFallback(err.data.mailtoUrl);
      }
      toast(err.message, "error");
    } finally {
      setEmailBusy(false);
    }
  }

  async function openResume() {
    setError("");
    setResumeBusy(true);
    try {
      const blob = await fetchBlob(`/api/applications/review/${id}/resume`);
      const name = app?.resumeFile?.name || "resume.pdf";
      const isPdf =
        (blob.type || "").includes("pdf") ||
        (app?.resumeFile?.mime || "").includes("pdf") ||
        name.toLowerCase().endsWith(".pdf");
      if (isPdf) {
        const pdfBlob = blob.type === "application/pdf" ? blob : new Blob([blob], { type: "application/pdf" });
        const url = URL.createObjectURL(pdfBlob);
        if (resumePreview?.url) URL.revokeObjectURL(resumePreview.url);
        setResumePreview({ url, name });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name || "resume.docx";
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast("Word (.docx) files download automatically; PDFs preview inline.", "info");
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setResumeBusy(false);
    }
  }

  function closeResumePreview() {
    if (resumePreview?.url) URL.revokeObjectURL(resumePreview.url);
    setResumePreview(null);
  }

  if (error && !app) {
    return (
      <div className="page">
        <Topbar />
        <div className="error">{error}</div>
        <Link className="btn ghost" to="/dashboard">Back to dashboard</Link>
      </div>
    );
  }
  if (!app) return <p className="muted center">Loading applicant...</p>;

  const st = STATUS_META[app.status] || { label: app.status, cls: "" };
  const candidateEmail = app.candidate?.email || app.extracted?.email || "";
  const candidatePhone = app.extracted?.phone || "";
  const candidateLinks = app.candidate?.profile?.links || {};
  const iv = app.interview;
  const ivSum = app.interviewSummary;
  const answered = (iv?.questions || []).filter((q) => q.transcript && q.transcript !== "__scoring__");
  const skipped = (iv?.questions || []).length - answered.length;
  const rounds = ["hr", "technical", "behavioral"]
    .map((key) => ({ key, qs: answered.filter((q) => q.round === key) }))
    .filter((r) => r.qs.length);

  return (
    <div className="page page-wide">
      <Topbar />

      <div className="card glass-card stack">
        <Link className="muted small no-print" to={`/jobs/${app.job._id}/applicants`}>
          ← Back to {app.job.title} applicants
        </Link>

        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>{app.candidate?.name || "Candidate"}</h2>
            <div className="muted small" style={{ margin: 0 }}>
              {app.candidate?.email}
              {app.extracted?.phone ? ` · ${app.extracted.phone}` : ""}
              {app.createdAt ? ` · Applied ${new Date(app.createdAt).toLocaleString()}` : ""}
            </div>
            <div className="chips" style={{ margin: "10px 0 0" }}>
              <span className={`chip ${st.cls}`}>{st.label}</span>
              {iv?.status === "in_progress" && iv?.liveState?.active && (
                <button
                  type="button"
                  className="chip ok radar-badge"
                  style={{ cursor: "pointer" }}
                  onClick={() => setTab("integrity")}
                  title="Jump to live integrity snapshots"
                >
                  <span className="radar-ping-wrap" aria-hidden="true">
                    <span className="radar-ping-ring" />
                    <span className="radar-ping-core" />
                  </span>
                  LIVE NOW · Q{iv.liveState.currentQuestionIndex || 1}/{iv.liveState.totalQuestions || iv.questions?.length || 0}
                  {iv.liveState.currentRound ? ` (${iv.liveState.currentRound})` : ""}
                  {iv.liveState.cameraOk ? " · Cam ON" : " · Cam OFF"}
                </button>
              )}
              {ivSum?.verdict && (
                <span className={`verdict-stamp ${VERDICT_CLS[ivSum.verdict] || "ok"}`}>
                  {ivSum.verdict}
                </span>
              )}
              {(app.retakeCount > 0 || app.previousInterviews?.length > 0) && (
                <span className="chip accent">
                  Attempt #{(app.retakeCount || 0) + 1} / {(app.maxRetakes ?? 3) + 1}
                </span>
              )}
            </div>
          </div>

          <div className="row" style={{ gap: 18 }}>
            <ScoreRing value={app.match?.score ?? 0} max={100} label="Resume Match" />
            {ivSum?.avgScore != null && (
              <ScoreRing value={ivSum.avgScore} max={5} suffix="/5" label="Interview" />
            )}
          </div>
        </div>

        <div className="actions no-print">
          <button
            className="btn small-btn"
            disabled={busy || app.status === "shortlisted"}
            onClick={() => openDecisionModal("shortlisted")}
          >
            Shortlist
          </button>
          <button
            className="btn danger small-btn"
            disabled={busy || app.status === "rejected"}
            onClick={() => openDecisionModal("rejected")}
          >
            Reject
          </button>
          {(app.status === "shortlisted" || app.status === "rejected") && (
            <button
              className="btn ghost small-btn"
              disabled={busy}
              onClick={reopenDecision}
            >
              Reopen review
            </button>
          )}
          {iv &&
            !["shortlisted", "rejected", "resume_rejected"].includes(app.status) &&
            (app.retakeCount || 0) < (app.maxRetakes ?? 3) && (
            <button
              type="button"
              className="btn ghost small-btn"
              disabled={busy}
              onClick={grantRetake}
            >
              Allow retake ({(app.maxRetakes ?? 3) - (app.retakeCount || 0)} left)
            </button>
          )}
          <button className="btn ghost small-btn" disabled={resumeBusy} onClick={openResume}>
            {resumeBusy ? "Opening..." : `Open resume (${app.resumeFile?.name || "file"})`}
          </button>
          {candidateEmail && (
            <button
              type="button"
              className="btn ghost small-btn"
              onClick={() => copyCandidateEmail(candidateEmail)}
            >
              Copy email
            </button>
          )}
          {candidatePhone && (
            <a className="btn ghost small-btn" href={`tel:${candidatePhone}`}>
              Call {candidatePhone}
            </a>
          )}
          {[
            { key: "linkedin", label: "LinkedIn" },
            { key: "github", label: "GitHub" },
            { key: "leetcode", label: "LeetCode" },
            { key: "portfolio", label: "Portfolio" },
            { key: "x", label: "X" },
          ].map((item) => {
            const href = safeHref(candidateLinks[item.key]);
            return href ? (
              <a key={item.key} className="btn ghost small-btn" href={href} target="_blank" rel="noreferrer">
                {item.label}
              </a>
            ) : null;
          })}
          <button type="button" className="btn ghost small-btn" onClick={() => setTab("contact")}>
            Email / Contact
          </button>
          <button type="button" className="btn ghost small-btn" onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </div>

        <div className="no-print">
          <SlidingTabs
            tabs={[
              { id: "overview", label: "Overview & Resume" },
              { id: "scorecard", label: `Scorecard (${answered.length})` },
              {
                id: "integrity",
                label: `Integrity ${iv?.proctoring?.enabled ? `(${iv.proctoring.riskScore ?? 0}%)` : ""}`,
              },
              { id: "contact", label: "Notes & Email" },
            ]}
            active={tab}
            onChange={setTab}
          />
        </div>

        {app.retakeRequest?.pending && (
          <div className="error stack" style={{ marginBottom: 0 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong>Candidate requested a retake</strong>
                <div className="small" style={{ marginTop: 4 }}>
                  Reported issue: "{app.retakeRequest.reason}"
                </div>
              </div>
              <div className="actions">
                <button type="button" className="btn small-btn" disabled={busy} onClick={grantRetake}>
                  Approve retake
                </button>
                <button type="button" className="btn ghost small-btn" disabled={busy} onClick={declineRetake}>
                  Decline
                </button>
              </div>
            </div>
          </div>
        )}

        {(app.previousInterviews || []).length > 0 && (
          <div className="stat-box" style={{ padding: "10px 14px" }}>
            <div className="muted small" style={{ margin: 0 }}>
              <strong>Previous archived attempts ({app.previousInterviews.length}):</strong>{" "}
              {app.previousInterviews
                .map((p, idx) => `#${idx + 1} (${p.answeredCount}/${p.totalCount} Qs — ${p.reason || "Reset"})`)
                .join(" · ")}
            </div>
          </div>
        )}

        {error && <div className="error">{error}</div>}
      </div>

      <div className={tab === "overview" ? "fade-in" : "print-only"}>
        <div className="card glass-card stack">
          <div className="round-title" style={{ marginTop: 0 }}>Resume check &amp; skill gaps</div>
          <div className="stat-grid">
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>Resume match</div>
              <div className="stat-val">{app.match?.score ?? 0}%</div>
              <div className="muted small" style={{ margin: 0 }}>Cutoff {app.job.atsCutoff}%</div>
            </div>
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>CGPA</div>
              <div className="stat-val">{app.extracted?.cgpa ?? "—"}</div>
              <div className="muted small" style={{ margin: 0 }}>
                {app.job.minCgpa != null ? `Min ${app.job.minCgpa}` : "No minimum"}
              </div>
            </div>
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>Experience</div>
              <div className="stat-val">{app.extracted?.experienceYears ?? 0} yrs</div>
            </div>
          </div>

          {app.extracted?.summary && (
            <div>
              <div className="muted small">Candidate summary</div>
              <p style={{ margin: "4px 0 0" }}>{app.extracted.summary}</p>
            </div>
          )}
          {app.match?.remark && (
            <div>
              <div className="muted small">AI fit remark</div>
              <p style={{ margin: "4px 0 0" }}>{app.match.remark}</p>
            </div>
          )}

          {(app.match?.matchedSkills?.length > 0 || app.match?.missingSkills?.length > 0) && (
            <div className="two-col">
              <div>
                <div className="muted small">Matched skills</div>
                <div className="chips" style={{ margin: "6px 0 0" }}>
                  {(app.match?.matchedSkills || []).length > 0 ? (
                    app.match.matchedSkills.map((s, idx) => (
                      <span
                        className="tag chip-cascade"
                        key={s}
                        style={{ marginLeft: 0, animationDelay: `${idx * 40}ms` }}
                      >
                        ✓ {s}
                      </span>
                    ))
                  ) : (
                    <span className="muted small">None matched</span>
                  )}
                </div>
              </div>
              <div>
                <div className="muted small">Missing skills</div>
                <div className="chips" style={{ margin: "6px 0 0" }}>
                  {(app.match?.missingSkills || []).length > 0 ? (
                    app.match.missingSkills.map((s, idx) => (
                      <span
                        className="chip warn chip-cascade"
                        key={s}
                        style={{ animationDelay: `${idx * 40}ms` }}
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="muted small">No gaps detected</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {(app.skillCrossCheck || []).length > 0 && (
            <div>
              <div className="muted small">Resume vs Interview cross-check</div>
              <div className="chips" style={{ margin: "6px 0 0" }}>
                {app.skillCrossCheck.map((c) => (
                  <span
                    key={c.skill}
                    className={`chip ${
                      c.status === "confirmed" ? "ok" : c.status === "weak" ? "warn" : "accent"
                    }`}
                  >
                    {c.skill}: {c.avgScore}/5 ({c.status === "weak" ? "claimed on resume, weak in interview" : c.status})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={tab === "scorecard" ? "fade-in" : "print-only"}>
        <div className="card glass-card">
          <div className="round-title" style={{ marginTop: 0 }}>Interview scorecard &amp; evidence</div>
          {!iv ? (
            <p className="muted" style={{ margin: 0 }}>
              This candidate has not started the AI interview yet.
            </p>
          ) : answered.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Interview status: {iv.status}. No questions have been answered yet.
            </p>
          ) : (
            <>
              <div className="row" style={{ alignItems: "baseline", gap: 16 }}>
                <p className="big-score">
                  {ivSum?.avgScore != null ? ivSum.avgScore.toFixed(1) : "—"} / 5
                </p>
                {ivSum?.verdict && (
                  <span className={`chip ${VERDICT_CLS[ivSum.verdict] || ""}`}>{ivSum.verdict}</span>
                )}
              </div>
              <div className="chips">
                <span className="chip">{answered.length} answered</span>
                {skipped > 0 && <span className="chip">{skipped} skipped</span>}
                <span className="chip">
                  Avg confidence {ivSum?.avgConfidence != null ? ivSum.avgConfidence.toFixed(1) : "—"}/5
                </span>
                <span className="chip">{iv.mode} mode</span>
              </div>
            </>
          )}
        </div>

        {rounds.map((r) => (
          <div className="card glass-card" key={r.key}>
            <div className="round-title">{ROUND_LABEL[r.key]}</div>
            <div className="chips">
              <span className="chip">Score {avg(r.qs.map(scoreOf)).toFixed(1)}/5</span>
              <span className="chip">
                Confidence {avg(r.qs.map((q) => q.analysis?.confidence || 0)).toFixed(1)}/5
              </span>
              <span className="chip">{r.qs.length} questions</span>
            </div>

            {r.qs.map((q) => (
              <div key={q._id} className="report-q">
                <b>
                  {answered.indexOf(q) + 1}. {q.text}
                </b>
                <div className="chips">
                  <span className="chip">Correctness {q.scores?.correctness ?? "-"}/5</span>
                  <span className="chip">Clarity {q.scores?.clarity ?? "-"}/5</span>
                  <span className="chip">Depth {q.scores?.depth ?? "-"}/5</span>
                  <span className="chip">Confidence {q.analysis?.confidence ?? "-"}/5</span>
                  <span className={`chip ${q.analysis?.confusion && q.analysis.confusion !== "none" ? "warn" : ""}`}>
                    Confusion: {q.analysis?.confusion || "none"}
                  </span>
                  <span className="chip">Filler words {q.analysis?.fillerWords ?? 0}</span>
                  <span className="chip">{q.analysis?.wordCount ?? 0} words</span>
                  {q.analysis?.wpm != null && <span className="chip">{q.analysis.wpm} WPM</span>}
                  {q.analysis?.pauses != null && <span className="chip">{q.analysis.pauses} pauses</span>}
                </div>
                <div className="muted small">Candidate answer</div>
                <div className="answer-box">{q.transcript}</div>
                {q.codeSnippet && (
                  <div>
                    <div className="muted small" style={{ marginTop: 6 }}>Written Code / Scratchpad Notes</div>
                    <pre className="answer-box mono" style={{ whiteSpace: "pre-wrap", fontSize: "0.86rem" }}>
                      {q.codeSnippet}
                    </pre>
                  </div>
                )}
                {q.analysis?.note && <p className="muted small">{q.analysis.note}</p>}
                <p>{q.feedback}</p>
                {q.idealAnswer && (
                  <div className="ideal-box">
                    <div className="muted small" style={{ marginBottom: 4 }}>Ideal answer (recruiter only)</div>
                    <div>{q.idealAnswer}</div>
                    {(q.missedPoints || []).length > 0 && (
                      <ul className="rules" style={{ marginTop: 8 }}>
                        {q.missedPoints.map((mp, idx) => (
                          <li key={idx}>{mp}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className={tab === "integrity" ? "fade-in" : "print-only"}>
        <div className="card glass-card stack">
          <div className="round-title" style={{ marginTop: 0 }}>Integrity &amp; proctoring</div>
          {!iv?.proctoring?.enabled ? (
            <p className="muted small" style={{ margin: 0 }}>
              No integrity session recorded for this interview.
            </p>
          ) : (
            <>
              <div className="chips" style={{ margin: 0 }}>
                <span
                  className={`chip ${
                    iv.proctoring.riskScore >= 50
                      ? "warn"
                      : iv.proctoring.riskScore >= 20
                      ? "accent"
                      : "ok"
                  }`}
                >
                  Risk score: {iv.proctoring.riskScore ?? 0} / 100
                </span>
                <span className="chip">
                  {iv.proctoring.calibrated ? "Calibrated" : "Uncalibrated"}
                </span>
              </div>
              <div className="stat-grid">
                <div className="stat-box">
                  <div className="muted small" style={{ margin: 0 }}>Looking away</div>
                  <div className="stat-val">{iv.proctoring.summary?.lookingAwayCount ?? 0}</div>
                </div>
                <div className="stat-box">
                  <div className="muted small" style={{ margin: 0 }}>Tab switches</div>
                  <div className="stat-val">{iv.proctoring.summary?.tabSwitchCount ?? 0}</div>
                </div>
                <div className="stat-box">
                  <div className="muted small" style={{ margin: 0 }}>No / multi face</div>
                  <div className="stat-val">
                    {(iv.proctoring.summary?.noFaceCount ?? 0) +
                      (iv.proctoring.summary?.multiFaceCount ?? 0)}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="muted small" style={{ margin: 0 }}>Phone alerts</div>
                  <div className="stat-val">{iv.proctoring.summary?.phoneCount ?? 0}</div>
                </div>
                <div className="stat-box">
                  <div className="muted small" style={{ margin: 0 }}>Escape attempts</div>
                  <div className="stat-val">{iv.proctoring.summary?.lockdownAttemptCount ?? 0}</div>
                </div>
              </div>
              {iv.terminationReason === "violation_limit" && (
                <div className="error" style={{ marginBottom: 0 }}>
                  Interview auto-terminated after reaching 3 lockdown / focus-loss violations.
                </div>
              )}

              {(iv.proctoring.snapshots || []).length > 0 && (
                <div className="stack" style={{ gap: 10 }}>
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <div className="row" style={{ alignItems: "center", gap: 10 }}>
                      <div className="round-title" style={{ margin: 0 }}>
                        Integrity Photos ({iv.proctoring.snapshots.length})
                      </div>
                      {iv.status === "in_progress" && iv.liveState?.active && (
                        <span className="chip ok">
                          <span className="status-dot dot-ok" />
                          Streaming live until interview ends
                        </span>
                      )}
                    </div>
                    <div className="actions" style={{ alignItems: "center" }}>
                      {iv.sebVerified && (
                        <span className="chip ok">Safe Exam Browser Verified</span>
                      )}
                      <button
                        type="button"
                        className="btn ghost small-btn"
                        onClick={() => {
                          const files = iv.proctoring.snapshots.map((s, idx) => ({
                            name: `${String(idx).padStart(2, "0")}-${s.kind}.jpg`,
                            data: dataUrlToBytes(s.image),
                          }));
                          files.push({
                            name: "integrity-summary.txt",
                            data: `Candidate: ${app.candidate?.name || ""} (${app.candidate?.email || ""})\nRole: ${app.job?.title || ""}\nRisk Score: ${iv.proctoring.riskScore ?? 0}/100\nSnapshots: ${iv.proctoring.snapshots.length}\n`,
                          });
                          const blob = buildZipBlob(files);
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `integrity-${(app.candidate?.name || "candidate").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.zip`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          setTimeout(() => URL.revokeObjectURL(url), 5000);
                        }}
                      >
                        Download Snapshots (.zip)
                      </button>
                    </div>
                  </div>
                  <div className="snapshot-grid">
                    {iv.proctoring.snapshots.map((s, idx) => (
                      <button
                        type="button"
                        key={idx}
                        className="snapshot-card"
                        onClick={() => setZoomPhoto(s)}
                      >
                        <img
                          src={s.image}
                          alt={s.kind}
                          className={s.kind === "screen" ? "snapshot-screen" : undefined}
                        />
                        <div className="snapshot-meta">
                          <span>
                            {s.kind === "baseline"
                              ? "Reference"
                              : s.kind === "flag"
                              ? "Flag capture"
                              : s.kind === "screen"
                              ? "Screen capture"
                              : "Random check"}
                            {s.questionIndex > 0 ? ` · Q${s.questionIndex}` : ""}
                          </span>
                          <span>{s.at ? new Date(s.at).toLocaleTimeString() : ""}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(iv.proctoring.events || []).length > 0 ? (
                <div className="stack">
                  {iv.proctoring.events.map((ev, idx) => (
                    <div className="list-item" key={idx}>
                      <span>
                        {ev.questionIndex > 0 && (
                          <span className="tag" style={{ marginRight: 6 }}>
                            Q{ev.questionIndex}{ev.questionTopic ? ` · ${ev.questionTopic}` : ""}
                          </span>
                        )}
                        <strong>{ev.type.replace(/_/g, " ")}</strong>
                        {ev.detail ? ` — ${ev.detail}` : ""}
                        {ev.durationSec > 0 ? ` (${ev.durationSec}s)` : ""}
                      </span>
                      <span className="muted small" style={{ margin: 0 }}>
                        {ev.at ? new Date(ev.at).toLocaleTimeString() : ""}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="ok-box" style={{ margin: 0 }}>No integrity flags recorded.</p>
              )}
            </>
          )}
        </div>
      </div>

      {tab === "contact" && (
        <div className="stack no-print fade-in">
          <div className="card glass-card stack">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div className="round-title" style={{ marginTop: 0 }}>Direct contact &amp; decision summary</div>
                <div className="muted small" style={{ margin: 0 }}>
                  {candidateEmail || "No email on file"}
                  {candidatePhone ? ` · ${candidatePhone}` : ""}
                </div>
              </div>
              <div className="actions">
                {candidateEmail && (
                  <>
                    <button type="button" className="btn ghost small-btn" onClick={() => copyCandidateEmail(candidateEmail)}>
                      Copy email
                    </button>
                    <a
                      className="btn ghost small-btn"
                      href={`mailto:${encodeURIComponent(candidateEmail)}?subject=${encodeURIComponent(emailForm.subject || `${app.job.title} — ${app.job.company}`)}`}
                    >
                      Open mail app
                    </a>
                  </>
                )}
                {candidatePhone && (
                  <a className="btn ghost small-btn" href={`tel:${candidatePhone}`}>Call candidate</a>
                )}
              </div>
            </div>
            {(app.status === "shortlisted" || app.status === "rejected") && app.decision?.candidateMessage && (
              <div className={app.status === "shortlisted" ? "ok-box" : "muted small"} style={{ margin: 0 }}>
                <strong>Visible to candidate:</strong> {app.decision.candidateMessage}
                {app.decision.contactEmail && (
                  <div className="small" style={{ marginTop: 4 }}>
                    Shared contact: <strong>{app.decision.contactEmail}</strong>
                  </div>
                )}
              </div>
            )}
          </div>

          <form
            className="card glass-card stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!panelComment.trim()) return;
              setPanelBusy(true);
              try {
                const r = await api(`/api/applications/review/${id}/team-feedback`, {
                  method: "POST",
                  body: { rating: panelRating, comment: panelComment.trim() },
                });
                setApp((prev) => ({ ...prev, teamFeedback: r.teamFeedback || [] }));
                setPanelComment("");
                toast("Panel review added", "ok");
              } catch (err) {
                toast(err.message, "error");
              } finally {
                setPanelBusy(false);
              }
            }}
          >
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div className="round-title" style={{ margin: 0 }}>
                Hiring Panel Feedback ({(app.teamFeedback || []).length})
              </div>
              <select
                aria-label="Reviewer rating"
                value={panelRating}
                onChange={(e) => setPanelRating(Number(e.target.value))}
                style={{ width: "auto", margin: 0, padding: "5px 10px", fontSize: "0.82rem" }}
              >
                <option value={5}>5 / 5 · Strong hire</option>
                <option value={4}>4 / 5 · Lean hire</option>
                <option value={3}>3 / 5 · Mixed / borderline</option>
                <option value={2}>2 / 5 · Lean no</option>
                <option value={1}>1 / 5 · No hire</option>
              </select>
            </div>
            {(app.teamFeedback || []).length > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                {app.teamFeedback.map((fb, idx) => (
                  <div className="stat-box stack" style={{ margin: 0, gap: 4 }} key={fb._id || idx}>
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                      <strong className="small">{fb.authorName || "Reviewer"}</strong>
                      <div className="row" style={{ gap: 6, alignItems: "center" }}>
                        <span className={`chip ${fb.rating >= 4 ? "ok" : fb.rating === 3 ? "accent" : "warn"}`}>
                          {fb.rating}/5
                        </span>
                        {fb.createdAt && (
                          <span className="muted small">{new Date(fb.createdAt).toLocaleDateString()}</span>
                        )}
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.88rem" }}>{fb.comment}</p>
                  </div>
                ))}
              </div>
            )}
            <textarea
              rows={2}
              placeholder="Leave collaborative rubric feedback for co-recruiters & hiring leads..."
              value={panelComment}
              onChange={(e) => setPanelComment(e.target.value)}
            />
            <div>
              <button className="btn ghost small-btn" disabled={panelBusy || !panelComment.trim()}>
                {panelBusy ? "Posting..." : "Post panel review"}
              </button>
            </div>
          </form>

          <form className="card glass-card stack" onSubmit={saveNote}>
            <div className="round-title" style={{ marginTop: 0 }}>Private recruiter note</div>
            <textarea
              rows={3}
              placeholder="Add private hiring notes (visible only to you, included in CSV export)..."
              value={note}
              onChange={(e) => {
                noteDirtyRef.current = true;
                setNote(e.target.value);
              }}
            />
            <div>
              <button className="btn ghost small-btn" disabled={busy}>
                {busy ? "Saving..." : "Save note"}
              </button>
            </div>
          </form>

          <form className="card glass-card stack" onSubmit={sendCustomEmail}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div className="round-title" style={{ margin: 0 }}>Email candidate</div>
              <div className="actions">
                <button
                  type="button"
                  className="btn ghost small-btn"
                  onClick={() =>
                    setEmailForm({
                      subject: `Next round invitation — ${app.job.title} at ${app.job.company}`,
                      message: `Hi ${app.candidate?.name || ""},\n\nCongratulations! We would like to invite you to the next interview round for ${app.job.title} at ${app.job.company}. Please reply with your availability.\n\nBest regards,\n${app.job.company}`,
                    })
                  }
                >
                  Shortlist template
                </button>
                <button
                  type="button"
                  className="btn ghost small-btn"
                  onClick={() =>
                    setEmailForm({
                      subject: `Update on your ${app.job.title} application`,
                      message: `Hi ${app.candidate?.name || ""},\n\nThank you for your time interviewing for ${app.job.title} at ${app.job.company}. At this stage we are moving ahead with other candidates, and we appreciate your interest.\n\nBest regards,\n${app.job.company}`,
                    })
                  }
                >
                  Rejection template
                </button>
              </div>
            </div>
            <input
              placeholder="Email subject"
              value={emailForm.subject}
              onChange={(e) => {
                emailDirtyRef.current = true;
                setEmailForm({ ...emailForm, subject: e.target.value });
              }}
              required
            />
            <textarea
              rows={5}
              placeholder="Write your custom message..."
              value={emailForm.message}
              onChange={(e) => {
                emailDirtyRef.current = true;
                setEmailForm({ ...emailForm, message: e.target.value });
              }}
              required
            />
            <div className="actions">
              <button className="btn small-btn" disabled={emailBusy}>
                {emailBusy ? "Sending..." : "Send email"}
              </button>
              {mailtoFallback && (
                <a className="btn ghost small-btn" href={mailtoFallback}>
                  Open in your email app
                </a>
              )}
            </div>
          </form>
        </div>
      )}

      {decisionModal && (
        <div className="modal-back" onClick={() => !busy && setDecisionModal(null)}>
          <form className="modal stack" onClick={(e) => e.stopPropagation()} onSubmit={submitDecision}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>
                {decisionModal.status === "shortlisted" ? "Shortlist Candidate" : "Mark Candidate Not Selected"}
              </h3>
              <button type="button" className="btn ghost small-btn" disabled={busy} onClick={() => setDecisionModal(null)}>
                Cancel
              </button>
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              This decision card and message appear immediately in <strong>{app.candidate?.name || "the candidate"}'s</strong> Verity dashboard.
            </p>
            <div>
              <label className="small muted">Message / next steps shown to candidate</label>
              <textarea
                rows={4}
                required
                value={decisionModal.candidateMessage}
                onChange={(e) => setDecisionModal((d) => ({ ...d, candidateMessage: e.target.value }))}
              />
            </div>
            {decisionModal.status === "shortlisted" && (
              <div>
                <label className="small muted">Contact email for candidate replies (optional)</label>
                <input
                  type="email"
                  placeholder="hr@company.com"
                  value={decisionModal.contactEmail}
                  onChange={(e) => setDecisionModal((d) => ({ ...d, contactEmail: e.target.value }))}
                />
              </div>
            )}
            {app.emailConfigured ? (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={decisionModal.sendEmail}
                  onChange={(e) => setDecisionModal((d) => ({ ...d, sendEmail: e.target.checked }))}
                />
                <span className="muted small" style={{ margin: 0 }}>
                  Also send email notification to {candidateEmail || "candidate"}
                </span>
              </label>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                Server SMTP isn't configured yet, so this updates the candidate's Verity dashboard right away. You can still send an external email from the <strong>Email / Contact</strong> tab afterwards.
              </p>
            )}
            <div className="actions" style={{ justifyContent: "flex-end" }}>
              <button
                type="submit"
                className={`btn ${decisionModal.status === "rejected" ? "danger" : ""}`}
                disabled={busy}
              >
                {busy
                  ? "Saving..."
                  : decisionModal.status === "shortlisted"
                  ? "Confirm Shortlist"
                  : "Confirm Rejection"}
              </button>
            </div>
          </form>
        </div>
      )}

      {resumePreview && (
        <div className="modal-back" onClick={closeResumePreview}>
          <div className="modal modal-wide stack" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{resumePreview.name}</h3>
              <div className="actions">
                <a className="btn ghost small-btn" href={resumePreview.url} target="_blank" rel="noreferrer">
                  Open in new tab
                </a>
                <a className="btn ghost small-btn" href={resumePreview.url} download={resumePreview.name}>
                  Download
                </a>
                <button type="button" className="btn small-btn" onClick={closeResumePreview}>
                  Close
                </button>
              </div>
            </div>
            <iframe className="pdf-frame" src={resumePreview.url} title={resumePreview.name} />
          </div>
        </div>
      )}
      {zoomPhoto && (
        <div className="modal-back" onClick={() => setZoomPhoto(null)}>
          <div className="modal stack" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>
                {zoomPhoto.kind === "baseline" ? "Reference Photo" : "Integrity Snapshot"}
              </h3>
              <button type="button" className="btn ghost small-btn" onClick={() => setZoomPhoto(null)}>
                Close
              </button>
            </div>
            <img
              src={zoomPhoto.image}
              alt={zoomPhoto.kind}
              style={{
                width: "100%",
                borderRadius: 12,
                transform: zoomPhoto.kind === "screen" ? "none" : "scaleX(-1)",
              }}
            />
            <div className="muted small">
              {zoomPhoto.detail || ""}
              {zoomPhoto.at ? ` · ${new Date(zoomPhoto.at).toLocaleString()}` : ""}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
