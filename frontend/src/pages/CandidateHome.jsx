import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useUI } from "../UIContext";
import { api } from "../api";
import Topbar from "../components/Topbar";
import ApplyModal from "../components/ApplyModal";
import SlidingTabs from "../components/SlidingTabs";
import { useIsMobile } from "../utils/device";

const EXPERIENCE_LABEL = {
  fresher: "Fresher (0 yrs)",
  "1-3": "1-3 years",
  "3-5": "3-5 years",
  "5+": "5+ years",
};

const STATUS_LABEL = {
  resume_rejected: "Resume did not match",
  eligible: "Eligible for interview",
  interviewed: "Under recruiter review",
  shortlisted: "Shortlisted",
  rejected: "Not selected",
};

const STATUS_CHIP = {
  shortlisted: "ok",
  rejected: "warn",
  interviewed: "accent",
  eligible: "accent",
  resume_rejected: "warn",
};

export default function CandidateHome() {
  const { confirm, toast, promptModal } = useUI();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isMobile = useIsMobile();

  const initialTab = searchParams.get("tab");
  const [tab, setTab] = useState(
    ["jobs", "applications", "practice", "history"].includes(initialTab) ? initialTab : "jobs"
  ); // jobs | applications | practice | history

  useEffect(() => {
    const reqTab = searchParams.get("tab");
    if (["jobs", "applications", "practice", "history"].includes(reqTab)) {
      setTab(reqTab);
    }
  }, [searchParams]);
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState([]);
  const [apps, setApps] = useState([]);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [error, setError] = useState("");
  const [applyJob, setApplyJob] = useState(null);

  const [practiceBusy, setPracticeBusy] = useState(false);
  const [practice, setPractice] = useState({
    role: "",
    experience: "fresher",
    skills: "",
    description: "",
    rounds: ["hr", "technical", "behavioral"],
    mode: "dynamic",
  });

  const loadHistory = () => api("/api/interviews").then(setHistory).catch((e) => setError(e.message));
  const loadApps = () => api("/api/applications/mine").then(setApps).catch((e) => setError(e.message));

  async function markDecisionSeen(applicationId) {
    try {
      await api("/api/applications/mine/mark-seen", {
        method: "POST",
        body: applicationId ? { applicationId } : {},
      });
      setApps((prev) =>
        prev.map((a) =>
          !applicationId || a._id === applicationId
            ? { ...a, decision: { ...(a.decision || {}), seenByCandidate: true } }
            : a
        )
      );
      window.dispatchEvent(new Event("verity-updates-changed"));
    } catch {}
  }

  useEffect(() => {
    Promise.all([
      api("/api/jobs").then(setJobs).catch((e) => setError(e.message)),
      loadHistory(),
      loadApps(),
    ]).finally(() => setLoading(false));
  }, []);

  const appByJob = {};
  apps.forEach((a) => {
    if (a.job) appByJob[a.job._id] = a;
  });

  const q = search.trim().toLowerCase();
  const visible = jobs.filter((j) => {
    if (typeFilter !== "all" && j.jobType !== typeFilter) return false;
    if (!q) return true;
    return (
      j.title.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      j.skills.some((s) => s.toLowerCase().includes(q))
    );
  });

  const dateOf = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  async function startPractice(e) {
    e.preventDefault();
    if (practice.rounds.length === 0) {
      toast("Select at least one round to practice.", "error");
      return;
    }
    setError("");
    setPracticeBusy(true);
    try {
      const iv = await api("/api/interviews/practice", { method: "POST", body: practice });
      navigate(`/interview/${iv._id}`);
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setPracticeBusy(false);
    }
  }

  const togglePracticeRound = (r) =>
    setPractice((p) => ({
      ...p,
      rounds: p.rounds.includes(r) ? p.rounds.filter((x) => x !== r) : [...p.rounds, r],
    }));

  async function removeOne(i) {
    const ok = await confirm({
      title: "Remove interview?",
      message: "Remove this interview from your history? The company keeps its own record.",
      confirmText: "Remove",
    });
    if (!ok) return;
    try {
      await api(`/api/interviews/${i._id}`, { method: "DELETE" });
      toast("Removed from history", "ok");
      loadHistory();
    } catch (e) {
      setError(e.message);
    }
  }

  async function clearAll() {
    const ok = await confirm({
      title: "Clear interview history?",
      message: "Clear your whole interview history? This cannot be undone.",
      confirmText: "Clear all",
      danger: true,
    });
    if (!ok) return;
    try {
      await api("/api/interviews", { method: "DELETE" });
      toast("History cleared", "ok");
      loadHistory();
    } catch (e) {
      setError(e.message);
    }
  }

  function jobAction(job) {
    const a = appByJob[job._id];
    if (!a)
      return <button className="btn small-btn" onClick={() => setApplyJob(job)}>Apply</button>;
    if (a.status === "resume_rejected")
      return <button className="btn ghost small-btn" onClick={() => setApplyJob(job)}>Apply again</button>;
    if (a.status === "eligible")
      return isMobile ? (
        <span className="chip warn">Interview on desktop</span>
      ) : (
        <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview</Link>
      );
    return (
      <span className={`chip ${STATUS_CHIP[a.status] || ""}`}>
        {STATUS_LABEL[a.status] || "Applied"}
      </span>
    );
  }

  const decisionHighlights = apps.filter(
    (a) =>
      a.decision?.seenByCandidate === false &&
      (a.status === "shortlisted" ||
        a.status === "rejected" ||
        (a.status === "eligible" && (a.retakeCount || 0) > 0))
  );

  return (
    <div className="page page-wide">
      <Topbar />

      <div className="card glass-card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Candidate Workspace</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Browse open jobs, track applications, run solo practice interviews, or review your history.
            </p>
          </div>
          <SlidingTabs
            tabs={[
              { id: "jobs", label: `Browse Jobs (${jobs.length})` },
              { id: "applications", label: `Applications (${apps.length})` },
              { id: "practice", label: "Practice Studio" },
              { id: "history", label: `History (${history.length})` },
            ]}
            active={tab}
            onChange={setTab}
          />
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      {decisionHighlights.length > 0 && (
        <div className="card glass-card stack fade-in" style={{ borderColor: "rgba(5, 150, 105, 0.35)" }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <div className="round-title" style={{ margin: 0 }}>New Hiring Decision Updates</div>
            <button type="button" className="btn ghost small-btn" onClick={() => markDecisionSeen()}>
              Dismiss all
            </button>
          </div>
          {decisionHighlights.map((a) => {
            const company = a.job?.company || "The hiring team";
            const title = a.job?.title || "this role";
            const shortlisted = a.status === "shortlisted";
            const isRetake = a.status === "eligible" && (a.retakeCount || 0) > 0;
            return (
              <div
                key={a._id}
                className={shortlisted || isRetake ? "ok-box stack" : "stat-box stack"}
                style={{ margin: 0, padding: "14px 16px" }}
              >
                <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <strong style={{ fontSize: "1.02rem" }}>
                      {shortlisted
                        ? `Congratulations! ${company} has shortlisted you for ${title}`
                        : isRetake
                        ? `Retake Approved (${company} · ${title})`
                        : `Application update from ${company} (${title})`}
                    </strong>
                    {a.decision?.candidateMessage && (
                      <p style={{ margin: "6px 0 0" }}>{a.decision.candidateMessage}</p>
                    )}
                    {isRetake && (
                      <div className="actions" style={{ marginTop: 10 }}>
                        <Link className="btn small-btn" to={`/lobby/${a._id}`}>
                          Start Retake Attempt #{(a.retakeCount || 0) + 1} →
                        </Link>
                      </div>
                    )}
                    {a.decision?.contactEmail && (
                      <div className="actions" style={{ marginTop: 10 }}>
                        <a
                          className="btn small-btn"
                          href={`mailto:${encodeURIComponent(a.decision.contactEmail)}?subject=${encodeURIComponent(`Next steps: ${title} at ${company}`)}`}
                        >
                          Contact {a.decision.contactEmail}
                        </a>
                        <button
                          type="button"
                          className="btn ghost small-btn"
                          onClick={() => {
                            navigator.clipboard?.writeText(a.decision.contactEmail);
                            toast("Recruiter email copied", "ok");
                          }}
                        >
                          Copy email
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn ghost small-btn"
                    onClick={() => markDecisionSeen(a._id)}
                  >
                    Mark read
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "jobs" && (
        <div className="card glass-card stack fade-in">
          <div className="two-col">
            <input
              placeholder="Search by title, company, or skill"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="all">All job types</option>
              <option value="full-time">Full-time</option>
              <option value="internship">Internship</option>
              <option value="part-time">Part-time</option>
              <option value="contract">Contract</option>
            </select>
          </div>

          {loading ? (
            <div className="job-grid">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          ) : visible.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No open jobs match your filters.</p>
          ) : (
            <div className="job-grid">
              {visible.map((job) => (
                <div className="job-card" key={job._id}>
                  <h3>
                    <Link to={`/jobs/${job._id}`} style={{ color: "inherit", textDecoration: "none" }}>
                      {job.title}
                    </Link>
                  </h3>
                  <div className="muted small" style={{ margin: 0 }}>
                    {job.company}{" "}
                    {job.companyVerified ? (
                      <span className="chip accent" style={{ padding: "1px 6px", fontSize: "0.72rem" }}>
                        Work Domain
                      </span>
                    ) : (
                      <span className="tag" style={{ fontSize: "0.72rem" }}>Personal Email</span>
                    )}{" "}
                    · {job.location} · {job.jobType}
                  </div>
                  <p className="job-desc">{job.description}</p>
                  <div className="chips" style={{ margin: 0 }}>
                    <span className="tag">{EXPERIENCE_LABEL[job.experience]}</span>
                    {job.salary && <span className="tag">{job.salary}</span>}
                    {job.skills.slice(0, 3).map((s) => (
                      <span className="tag" key={s}>{s}</span>
                    ))}
                  </div>
                  <div className="actions">
                    {jobAction(job)}
                    <Link className="btn ghost small-btn" to={`/jobs/${job._id}`}>Details</Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "applications" && (
        <div className="card glass-card fade-in">
          <h3 style={{ marginTop: 0 }}>Your applications</h3>
          {apps.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              You have not applied to any job yet. Browse open roles to get started.
            </p>
          ) : (
            apps.map((a) => (
              <div className="history-row" key={a._id} style={{ alignItems: "flex-start" }}>
                <div style={{ flex: 1 }}>
                  <div className="row" style={{ gap: 8, alignItems: "center" }}>
                    <strong>{a.job?.title || "Job removed"}</strong>
                    <span className="muted small">{a.job?.company}</span>
                    <span className={`chip ${STATUS_CHIP[a.status] || ""}`}>
                      {STATUS_LABEL[a.status] || a.status}
                    </span>
                  </div>
                  <div className="muted small" style={{ marginTop: 4 }}>
                    Resume match {a.match?.score ?? 0}% · Applied {dateOf(a.createdAt)}
                    {a.decision?.decidedAt ? ` · Updated ${dateOf(a.decision.decidedAt)}` : ""}
                    {(a.retakeCount > 0 || a.interviewProgress) && (
                      <>
                        {" "}· Attempt {(a.retakeCount || 0) + 1} / 4
                        {a.interviewProgress
                          ? ` (${a.interviewProgress.answeredCount}/${a.interviewProgress.totalCount} Qs)`
                          : ""}
                      </>
                    )}
                  </div>
                  {a.retakeRequest?.pending && (
                    <div className="muted small" style={{ marginTop: 4 }}>
                      Retake request pending recruiter review: "{a.retakeRequest.reason}"
                    </div>
                  )}
                  {!a.retakeRequest?.pending && a.retakeRequest?.declinedReason && (
                    <div className="muted small" style={{ marginTop: 4 }}>
                      Retake request declined: "{a.retakeRequest.declinedReason}"
                    </div>
                  )}
                  {(a.status === "shortlisted" || a.status === "rejected") && (
                    <div
                      className={a.status === "shortlisted" ? "ok-box" : "stat-box"}
                      style={{ marginTop: 8, marginBottom: 0, padding: "10px 12px" }}
                    >
                      <div className="small">
                        <strong>
                          {a.status === "shortlisted"
                            ? `${a.job?.company || "Company"} shortlisted you:`
                            : `${a.job?.company || "Company"} update:`}
                        </strong>{" "}
                        {a.decision?.candidateMessage ||
                          (a.status === "shortlisted"
                            ? "You have been shortlisted. The hiring team will reach out with next steps."
                            : "We are moving forward with other candidates for this role.")}
                      </div>
                      {a.decision?.contactEmail && (
                        <div className="actions" style={{ marginTop: 8 }}>
                          <a
                            className="btn small-btn"
                            href={`mailto:${encodeURIComponent(a.decision.contactEmail)}?subject=${encodeURIComponent(`Next steps: ${a.job?.title || "Role"} at ${a.job?.company || ""}`)}`}
                          >
                            Reply to {a.decision.contactEmail}
                          </a>
                          <button
                            type="button"
                            className="btn ghost small-btn"
                            onClick={() => {
                              navigator.clipboard?.writeText(a.decision.contactEmail);
                              toast("Recruiter email copied", "ok");
                            }}
                          >
                            Copy email
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="actions">
                  {a.status === "eligible" &&
                    a.job &&
                    a.job.status !== "closed" &&
                    (!a.job.deadline || new Date(a.job.deadline) >= new Date()) && (
                    isMobile ? (
                      <span className="chip warn">Interview on desktop</span>
                    ) : (
                      <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview</Link>
                    )
                  )}
                  {["eligible", "resume_rejected"].includes(a.status) &&
                    (!a.interviewProgress || a.interviewProgress.answeredCount === 0) && (
                    <button
                      type="button"
                      className="btn ghost small-btn"
                      onClick={async () => {
                        const ok = await confirm({
                          title: "Withdraw application?",
                          message: "This removes your current submission so you can re-apply with an updated resume or opt out.",
                          confirmText: "Withdraw",
                          danger: true,
                        });
                        if (!ok) return;
                        try {
                          await api(`/api/applications/${a._id}`, { method: "DELETE" });
                          toast("Application withdrawn", "ok");
                          loadApps();
                          window.dispatchEvent(new Event("verity-updates-changed"));
                        } catch (err) {
                          toast(err.message, "error");
                        }
                      }}
                    >
                      Withdraw
                    </button>
                  )}
                </div>
                {a.status !== "eligible" && a.interview && (
                  <div className="actions">
                    <Link className="btn ghost small-btn" to={`/interview/${a.interview}/report`}>
                      {a.job?.showCandidateReport ? "View report" : "View status"}
                    </Link>
                    {a.status === "interviewed" &&
                      (a.retakeCount || 0) < 3 &&
                      !a.retakeRequest?.pending && (
                        <button
                          type="button"
                          className="btn ghost small-btn"
                          onClick={async () => {
                            const reason = await promptModal({
                              title: "Report technical issue for retake",
                              message:
                                "Describe the technical glitch you faced (e.g. mic/camera failed, network disconnected). Early interruptions unlock immediately (max 4 total attempts).",
                              placeholder: "e.g. Mic cut out on Q2",
                              confirmText: "Submit issue",
                            });
                            if (!reason) return;
                            try {
                              const r = await api(`/api/applications/${a._id}/report-issue`, {
                                method: "POST",
                                body: { reason },
                              });
                              toast(r.message, "ok");
                              loadApps();
                            } catch (err) {
                              toast(err.message, "error");
                            }
                          }}
                        >
                          Tech issue / Retake
                        </button>
                      )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === "practice" && (
        <form className="card glass-card stack fade-in" onSubmit={startPractice}>
          <div>
            <h3 style={{ margin: "0 0 4px" }}>Practice Studio</h3>
            <p className="muted small" style={{ margin: 0 }}>
              Choose your target role, optional job description, and which rounds you want to practice. Full AI feedback &amp; scorecards are unlocked immediately afterwards.
            </p>
          </div>
          <div className="two-col">
            <input
              placeholder="Target role (e.g. Frontend Developer)"
              value={practice.role}
              onChange={(e) => setPractice({ ...practice, role: e.target.value })}
              required
            />
            <select
              value={practice.experience}
              onChange={(e) => setPractice({ ...practice, experience: e.target.value })}
            >
              {Object.entries(EXPERIENCE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <input
            placeholder="Skills or focus topics (optional, comma-separated)"
            value={practice.skills}
            onChange={(e) => setPractice({ ...practice, skills: e.target.value })}
          />
          <textarea
            rows={4}
            placeholder="Optional job description to practice against..."
            value={practice.description}
            onChange={(e) => setPractice({ ...practice, description: e.target.value })}
          />
          <div className="filter-bar">
            {["hr", "technical", "behavioral"].map((r) => (
              <button
                key={r}
                type="button"
                className={`pill-btn ${practice.rounds.includes(r) ? "active" : ""}`}
                onClick={() => togglePracticeRound(r)}
              >
                {r === "hr" ? "HR round" : r === "technical" ? "Technical round" : "Behavioral round"}
              </button>
            ))}
            <select
              style={{ width: "auto", marginBottom: 0 }}
              value={practice.mode}
              onChange={(e) => setPractice({ ...practice, mode: e.target.value })}
            >
              <option value="dynamic">Dynamic length</option>
              <option value="fixed">Fixed length</option>
            </select>
          </div>
          {isMobile && (
            <div className="error" style={{ marginBottom: 0 }}>
              Interviews are blocked on phones. You can browse &amp; apply on mobile, then use a desktop or laptop to run Practice Studio.
            </div>
          )}
          <div>
            <button className="btn" disabled={practiceBusy || isMobile}>
              {practiceBusy ? "Preparing practice questions..." : "Start practice interview"}
            </button>
          </div>
        </form>
      )}

      {tab === "history" && (
        <div className="card glass-card fade-in">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>Your interview history</h3>
            {history.length > 0 && (
              <button className="btn ghost small-btn" onClick={clearAll}>Clear history</button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No interviews yet.</p>
          ) : (
            history.map((i) => (
              <div className="history-row" key={i._id}>
                <Link
                  to={
                    i.status === "completed"
                      ? `/interview/${i._id}/report`
                      : !i.isPractice || i.isTestMode
                      ? `/lobby/interview/${i._id}${i.isTestMode ? "?test=1" : ""}`
                      : `/interview/${i._id}`
                  }
                >
                  <div>
                    <strong>{i.role}</strong>{" "}
                    {i.isPractice && <span className="tag">Practice</span>}
                    {i.experience && <span className="tag">{EXPERIENCE_LABEL[i.experience]}</span>}
                    <span className="muted small"> {dateOf(i.createdAt)}</span>
                  </div>
                  <div className="muted small">
                    {i.status === "completed"
                      ? i.canViewReport
                        ? "Completed · view report"
                        : "Submitted · under recruiter review"
                      : "In progress · continue"}
                  </div>
                </Link>
                <button className="btn ghost small-btn" onClick={() => removeOne(i)}>Remove</button>
              </div>
            ))
          )}
        </div>
      )}

      {applyJob && (
        <ApplyModal
          job={applyJob}
          onClose={() => {
            setApplyJob(null);
            loadApps();
          }}
        />
      )}
    </div>
  );
}
