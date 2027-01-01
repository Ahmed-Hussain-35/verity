import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useUI } from "../UIContext";
import VerityLogo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { buildZipBlob, dataUrlToBytes } from "../utils/zip";

const ROUND_LABEL = {
  hr: "HR round",
  technical: "Technical round",
  behavioral: "Behavioral round",
};

const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const scoreOf = (q) =>
  ((q.scores?.correctness || 0) + (q.scores?.clarity || 0) + (q.scores?.depth || 0)) / 3;

export default function InterviewReport() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { promptModal, toast } = useUI();
  const [interview, setInterview] = useState(null);
  const [zoomPhoto, setZoomPhoto] = useState(null);
  const [retakeBusy, setRetakeBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api(`/api/interviews/${id}`).then(setInterview).catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (!zoomPhoto) return;
    const onKey = (e) => {
      if (e.key === "Escape") setZoomPhoto(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomPhoto]);

  if (error)
    return (
      <div className="page">
        <div className="error">{error}</div>
        <Link to="/">Back to home</Link>
      </div>
    );
  if (!interview) return <p className="muted center">Loading report...</p>;

  if (interview.status !== "completed")
    return (
      <div className="page">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>This interview is still in progress</h2>
          <p className="muted">Your feedback appears here once you finish the interview.</p>
          <Link className="btn" to={`/interview/${id}`}>Continue interview →</Link>
        </div>
      </div>
    );

  const appStatus = interview.applicationStatus;
  const msg = interview.decision?.candidateMessage;
  const contact = interview.decision?.contactEmail;

  const renderApplicationOutcome = () => {
    if (interview.isPractice || !interview.applicationId) return null;
    return (
      <>
        {appStatus === "shortlisted" ? (
          <div className="ok-box stack" style={{ margin: 0 }}>
            <strong>
              Congratulations! {interview.company || "The hiring team"} has shortlisted you for this role.
            </strong>
            {msg && <p style={{ margin: 0 }}>{msg}</p>}
            {contact && (
              <div className="actions" style={{ marginTop: 6 }}>
                <a
                  className="btn small-btn"
                  href={`mailto:${encodeURIComponent(contact)}?subject=${encodeURIComponent(`Next steps: ${interview.jobTitle || interview.role}`)}`}
                >
                  Contact {contact}
                </a>
              </div>
            )}
          </div>
        ) : appStatus === "rejected" ? (
          <div className="stat-box stack" style={{ margin: 0 }}>
            <strong>
              {interview.company || "The company"} moved forward with other candidates for this round.
            </strong>
            {msg && <p className="muted" style={{ margin: 0 }}>{msg}</p>}
          </div>
        ) : null}
        {appStatus !== "shortlisted" &&
          appStatus !== "rejected" &&
          (interview.retakeCount || 0) < 3 && (
            <div className="stat-box stack" style={{ margin: 0 }}>
              {interview.retakeRequest?.pending ? (
                <div className="small">
                  <strong>Retake request pending review</strong> — "{interview.retakeRequest.reason}"
                </div>
              ) : (
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <div className="small">
                    <strong>Faced a mic, camera, or network glitch mid-interview?</strong>
                    <div className="muted small" style={{ margin: 0 }}>
                      {interview.answeredCount != null && interview.totalCount
                        ? `${interview.answeredCount}/${interview.totalCount} questions answered · `
                        : ""}
                      Attempt {(interview.retakeCount || 0) + 1} of 4
                      {interview.retakeRequest?.declinedReason
                        ? ` · Previous request declined: ${interview.retakeRequest.declinedReason}`
                        : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn ghost small-btn"
                    disabled={retakeBusy}
                    onClick={async () => {
                      const reason = await promptModal({
                        title: "Report technical issue for retake",
                        message:
                          "Describe what went wrong (e.g. mic disconnected on Q2, camera dropped). Early hardware drops unlock immediately (up to 4 total attempts); later requests go to the recruiter.",
                        placeholder: "e.g. Microphone lost signal during question 2",
                        confirmText: "Submit issue",
                      });
                      if (!reason) return;
                      setRetakeBusy(true);
                      try {
                        const r = await api(`/api/applications/${interview.applicationId}/report-issue`, {
                          method: "POST",
                          body: { reason },
                        });
                        toast(r.message, "ok");
                        if (r.autoApproved) {
                          navigate(`/lobby/${interview.applicationId}`, { replace: true });
                        } else {
                          setInterview((prev) => ({
                            ...prev,
                            retakeRequest: { pending: true, reason },
                          }));
                        }
                      } catch (err) {
                        toast(err.message, "error");
                      } finally {
                        setRetakeBusy(false);
                      }
                    }}
                  >
                    {retakeBusy ? "Submitting..." : "Report issue / Retake"}
                  </button>
                </div>
              )}
            </div>
          )}
      </>
    );
  };

  if (interview.reportHidden) {
    return (
      <div className="page">
        <header className="topbar sticky-nav">
          <Link className="brand-link" to="/">
            <VerityLogo size={26} />
            <span className="brand">Verity</span>
          </Link>
          <div className="actions">
            <ThemeToggle compact />
            <Link className="btn ghost small-btn" to="/dashboard?tab=applications">← Back to applications</Link>
          </div>
        </header>
        <div className="card glass-card stack">
          <div className="round-title" style={{ marginTop: 0 }}>
            {appStatus === "shortlisted"
              ? "Application Shortlisted"
              : appStatus === "rejected"
              ? "Application Update"
              : "Interview Submitted"}
          </div>
          <h2 style={{ margin: 0 }}>{interview.jobTitle || interview.role}</h2>
          {interview.company && <div className="muted">{interview.company}</div>}
          {renderApplicationOutcome()}
          {appStatus !== "shortlisted" && appStatus !== "rejected" && (
            <div className="ok-box">
              Your interview responses have been recorded and sent to {interview.company || "the recruiter"} for review.
            </div>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            Detailed AI scores and evaluation feedback are restricted to the hiring team for this position.
          </p>
        </div>
      </div>
    );
  }

  const answered = interview.questions.filter((q) => q.transcript && q.transcript !== "__scoring__");
  const skipped = interview.questions.length - answered.length;
  const overall = avg(answered.map(scoreOf));
  const correctnessAvg = avg(answered.map((q) => q.scores?.correctness || 0));
  const clarityAvg = avg(answered.map((q) => q.scores?.clarity || 0));
  const depthAvg = avg(answered.map((q) => q.scores?.depth || 0));
  const confidenceAvg = avg(answered.map((q) => q.analysis?.confidence || 0));

  const strengths = [...new Set(answered.filter((q) => scoreOf(q) >= 3.5).map((q) => q.topic))];
  const weak = [...new Set(answered.filter((q) => scoreOf(q) < 3).map((q) => q.topic))];
  const unsure = [
    ...new Set(
      answered
        .filter((q) => q.analysis?.confusion && q.analysis.confusion !== "none")
        .map((q) => q.topic)
    ),
  ];

  const tier =
    overall >= 3.8
      ? { label: "Strong Performance", cls: "ok" }
      : overall >= 2.6
      ? { label: "Solid Foundation", cls: "accent" }
      : { label: "Needs Improvement", cls: "warn" };

  function exportCsv() {
    const csvCell = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = ["Question #", "Round", "Topic", "Question", "Your Answer", "Correctness", "Clarity", "Depth", "Confidence", "WPM", "Feedback"];
    const rows = answered.map((q, idx) => [
      idx + 1,
      q.round,
      q.topic,
      q.text,
      q.transcript,
      q.scores?.correctness ?? "",
      q.scores?.clarity ?? "",
      q.scores?.depth ?? "",
      q.analysis?.confidence ?? "",
      q.analysis?.wpm ?? "",
      q.feedback || "",
    ]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `feedback-${(interview.role || "interview").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const metrics = [
    { label: "Correctness", value: correctnessAvg },
    { label: "Clarity", value: clarityAvg },
    { label: "Depth", value: depthAvg },
    { label: "Confidence", value: confidenceAvg },
  ];

  return (
    <div className="page page-wide">
      <header className="topbar sticky-nav no-print">
        <Link className="brand-link" to="/">
          <VerityLogo size={26} />
          <span className="brand">Verity</span>
        </Link>
        <div className="actions">
          <ThemeToggle compact />
          <button type="button" className="btn ghost small-btn" onClick={() => window.print()}>
            Print / PDF
          </button>
          <button type="button" className="btn small-btn" onClick={exportCsv} disabled={!answered.length}>
            Export as CSV
          </button>
          <Link className="btn ghost small-btn" to="/dashboard">← Dashboard</Link>
        </div>
      </header>

      {!interview.isPractice && (appStatus === "shortlisted" || appStatus === "rejected" || (interview.applicationId && (interview.retakeCount || 0) < 3)) && (
        <div className="card glass-card stack fade-in">
          {renderApplicationOutcome()}
        </div>
      )}

      <div className="card glass-card stack fade-in">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div className="round-title" style={{ marginTop: 0 }}>Interview Feedback</div>
            <h2 style={{ margin: "0 0 4px" }}>{interview.role}</h2>
            <p className="muted small" style={{ margin: 0 }}>
              {new Date(interview.createdAt).toLocaleString()} · {answered.length} answered
              {skipped > 0 ? ` · ${skipped} skipped` : ""}
            </p>
          </div>
          <span className={`verdict-stamp ${tier.cls === "warn" ? "warn" : "ok"}`}>{tier.label}</span>
        </div>

        {answered.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No questions were answered in this interview.</p>
        ) : (
          <div className="feedback-banner">
            <div>
              <div className="kicker" style={{ color: "var(--accent-ink)", opacity: 0.78 }}>Overall Rating</div>
              <div className="feedback-big-score">
                {overall.toFixed(1)} <span>out of 5</span>
              </div>
            </div>
            <span className="chip" style={{ background: "rgba(33,21,14,0.16)", borderColor: "rgba(33,21,14,0.28)", color: "var(--accent-ink)" }}>
              {tier.label}
            </span>
          </div>
        )}
      </div>

      {answered.length > 0 && (
        <>
          <div className="two-col">
            <div className="card glass-card stack">
              <div className="round-title" style={{ marginTop: 0, color: "var(--ok)" }}>Notable Strengths</div>
              {strengths.length > 0 ? (
                <ul className="rules" style={{ color: "var(--text)" }}>
                  {strengths.map((s) => <li key={s}>Strong clarity &amp; depth on <strong>{s}</strong></li>)}
                </ul>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>Keep practicing specific technical examples to boost topic scores.</p>
              )}
            </div>

            <div className="card glass-card stack">
              <div className="round-title" style={{ marginTop: 0 }}>Areas for Improvement</div>
              {weak.length > 0 || unsure.length > 0 ? (
                <ul className="rules">
                  {weak.map((w) => <li key={`w-${w}`}>Deepen concrete architecture details on <strong>{w}</strong></li>)}
                  {unsure.map((u) => <li key={`u-${u}`}>Practice clearer framing for <strong>{u}</strong></li>)}
                </ul>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>Consistent answers across all covered topics.</p>
              )}
            </div>
          </div>

          <div className="card glass-card stack">
            <div className="round-title" style={{ marginTop: 0 }}>Skills Scorecard</div>
            <div className="score-meters-grid">
              {metrics.map((m, idx) => (
                <div className="meter-row" key={m.label}>
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                    <strong>{m.label}</strong>
                    <span className="muted small">{m.value.toFixed(1)} / 5</span>
                  </div>
                  <div className="meter">
                    <span
                      className="meter-fill-anim"
                      style={{
                        width: `${Math.min(100, (m.value / 5) * 100)}%`,
                        animationDelay: `${idx * 90}ms`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card glass-card stack">
            <div className="round-title" style={{ marginTop: 0 }}>Question Analysis</div>
            {answered.map((q, idx) => {
              const s = scoreOf(q);
              return (
                <div key={q._id} className="report-q">
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div style={{ flex: 1 }}>
                      <div className="muted small" style={{ marginBottom: 4 }}>
                        {ROUND_LABEL[q.round] || q.round} · {q.topic}
                      </div>
                      <b>Question {idx + 1}: {q.text}</b>
                    </div>
                    <span className={`chip ${s >= 3.5 ? "ok" : s >= 2.5 ? "accent" : "warn"}`}>
                      {s.toFixed(1)} / 5
                    </span>
                  </div>

                  <div className="muted small" style={{ marginTop: 10 }}>Your Answer</div>
                  <div className="answer-box">{q.transcript}</div>
                  {q.codeSnippet && (
                    <div>
                      <div className="muted small" style={{ marginTop: 6 }}>Written Code / Scratchpad Notes</div>
                      <pre className="answer-box mono" style={{ whiteSpace: "pre-wrap", fontSize: "0.86rem" }}>
                        {q.codeSnippet}
                      </pre>
                    </div>
                  )}

                  <div className="chips">
                    <span className="tag">Correctness {q.scores?.correctness ?? "-"}/5</span>
                    <span className="tag">Clarity {q.scores?.clarity ?? "-"}/5</span>
                    <span className="tag">Depth {q.scores?.depth ?? "-"}/5</span>
                    <span className="tag">Confidence {q.analysis?.confidence ?? "-"}/5</span>
                    {q.analysis?.wpm > 0 && <span className="tag">{q.analysis.wpm} WPM</span>}
                    <span className="tag">{q.analysis?.wordCount ?? 0} words</span>
                  </div>

                  {q.analysis?.note && <p className="muted small">{q.analysis.note}</p>}
                  <p style={{ marginBottom: 4 }}>{q.feedback}</p>
                </div>
              );
            })}
          </div>
        </>
      )}

      {interview.proctoring?.enabled && (
        <div className="card glass-card stack">
          <div className="round-title" style={{ marginTop: 0 }}>
            Integrity &amp; Proctoring Report {interview.isTestMode ? "(Test Mode)" : ""}
          </div>
          <div className="chips" style={{ margin: 0 }}>
            <span
              className={`chip ${
                interview.proctoring.riskScore >= 50
                  ? "warn"
                  : interview.proctoring.riskScore >= 20
                  ? "accent"
                  : "ok"
              }`}
            >
              Risk score: {interview.proctoring.riskScore ?? 0} / 100
            </span>
            <span className="chip">
              {interview.proctoring.calibrated ? "Calibrated" : "Uncalibrated"}
            </span>
          </div>

          <div className="stat-grid">
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>Looking away</div>
              <div className="stat-val">{interview.proctoring.summary?.lookingAwayCount ?? 0}</div>
            </div>
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>Tab switches</div>
              <div className="stat-val">{interview.proctoring.summary?.tabSwitchCount ?? 0}</div>
            </div>
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>No / multi face</div>
              <div className="stat-val">
                {(interview.proctoring.summary?.noFaceCount ?? 0) +
                  (interview.proctoring.summary?.multiFaceCount ?? 0)}
              </div>
            </div>
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>Phone alerts</div>
              <div className="stat-val">{interview.proctoring.summary?.phoneCount ?? 0}</div>
            </div>
            <div className="stat-box">
              <div className="muted small" style={{ margin: 0 }}>Escape attempts</div>
              <div className="stat-val">{interview.proctoring.summary?.lockdownAttemptCount ?? 0}</div>
            </div>
          </div>

          {interview.terminationReason === "violation_limit" && (
            <div className="error" style={{ marginBottom: 0 }}>
              Session auto-terminated after reaching 3 lockdown / focus-loss violations.
            </div>
          )}

          {(interview.proctoring.snapshots || []).length > 0 && (
            <div className="stack" style={{ gap: 10 }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div className="round-title" style={{ margin: 0 }}>
                  Integrity Photos ({interview.proctoring.snapshots.length})
                </div>
                <button
                  type="button"
                  className="btn ghost small-btn"
                  onClick={() => {
                    const files = interview.proctoring.snapshots.map((s, idx) => ({
                      name: `${String(idx).padStart(2, "0")}-${s.kind}.jpg`,
                      data: dataUrlToBytes(s.image),
                    }));
                    files.push({
                      name: "integrity-summary.txt",
                      data: `Session: ${interview.role}\nRisk Score: ${interview.proctoring.riskScore ?? 0}/100\nSnapshots: ${interview.proctoring.snapshots.length}\n`,
                    });
                    const blob = buildZipBlob(files);
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `test-integrity-${interview._id}.zip`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 5000);
                  }}
                >
                  Download Snapshots (.zip)
                </button>
              </div>
              <div className="snapshot-grid">
                {interview.proctoring.snapshots.map((s, idx) => (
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
                      </span>
                      <span>{s.at ? new Date(s.at).toLocaleTimeString() : ""}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(interview.proctoring.events || []).length > 0 ? (
            <div className="stack">
              {interview.proctoring.events.map((ev, idx) => (
                <div className="list-item" key={idx}>
                  <span>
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
