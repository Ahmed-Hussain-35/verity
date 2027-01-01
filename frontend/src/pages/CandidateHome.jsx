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

const STATUS_TONE = {
  shortlisted: "ok",
  rejected: "warn",
  interviewed: "accent",
  eligible: "ok",
  resume_rejected: "warn",
};

const TYPE_OPTIONS = [
  { id: "all", label: "All roles" },
  { id: "full-time", label: "Full-time" },
  { id: "internship", label: "Internship" },
  { id: "part-time", label: "Part-time" },
  { id: "contract", label: "Contract" },
];

const ROUND_INFO = [
  { id: "hr", title: "HR", desc: "Background & communication" },
  { id: "technical", title: "Technical", desc: "Concepts + coding scratchpad" },
  { id: "behavioral", title: "Behavioral", desc: "Ownership & teamwork" },
];

const PRACTICE_PRESETS = [
  {
    label: "Frontend",
    role: "Frontend Developer",
    experience: "1-3",
    skills: "React, TypeScript, CSS, Performance",
    rounds: ["hr", "technical", "behavioral"],
  },
  {
    label: "Backend",
    role: "Backend Engineer",
    experience: "1-3",
    skills: "Node.js, Express, MongoDB, System Design",
    rounds: ["hr", "technical", "behavioral"],
  },
  {
    label: "Full-Stack",
    role: "Full-Stack Software Engineer",
    experience: "fresher",
    skills: "JavaScript, React, SQL, Data Structures",
    rounds: ["hr", "technical"],
  },
  {
    label: "Data / ML",
    role: "Machine Learning Engineer",
    experience: "1-3",
    skills: "Python, PyTorch, SQL, Evaluation",
    rounds: ["technical", "behavioral"],
  },
];

export default function CandidateHome() {
  const { confirm, toast, promptModal } = useUI();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isMobile = useIsMobile();

  const initialTab = searchParams.get("tab");
  const [tab, setTab] = useState(
    ["jobs", "applications", "practice", "history"].includes(initialTab) ? initialTab : "jobs"
  );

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

  useEffect(() => {
    Promise.all([
      api("/api/jobs").then(setJobs).catch((e) => setError(e.message)),
      loadHistory(),
      loadApps(),
    ]).finally(() => setLoading(false));
    const syncApps = () => loadApps();
    window.addEventListener("verity-updates-changed", syncApps);
    return () => window.removeEventListener("verity-updates-changed", syncApps);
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
      (j.title || "").toLowerCase().includes(q) ||
      (j.company || "").toLowerCase().includes(q) ||
      (j.skills || []).some((s) => s.toLowerCase().includes(q))
    );
  });

  const dateOf = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const dateTimeOf = (d) =>
    new Date(d).toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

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
      return <button className="btn ghost small-btn" onClick={() => setApplyJob(job)}>Re-apply</button>;
    if (a.status === "eligible")
      return isMobile ? (
        <span className="cw-status-inline"><span className="cw-dot warn" />Desktop only</span>
      ) : (
        <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview</Link>
      );
    return (
      <span className="cw-status-inline">
        <span className={`cw-dot ${STATUS_TONE[a.status] || ""}`} />
        {STATUS_LABEL[a.status] || "Applied"}
      </span>
    );
  }

  const estMinutes = practice.rounds.length * (practice.mode === "fixed" ? 7 : 5);

  return (
    <div className="page page-wide cw-shell">
      <Topbar />

      <header className="cw-header">
        <div>
          <h1>Candidate Workspace</h1>
          <p className="muted small" style={{ margin: 0 }}>
            Open roles, active applications, mock voice interviews, and session history.
          </p>
        </div>
        <SlidingTabs
          tabs={[
            { id: "jobs", label: "Browse Jobs" },
            { id: "applications", label: `Applications (${apps.length})` },
            { id: "practice", label: "Practice Studio" },
            { id: "history", label: `History (${history.length})` },
          ]}
          active={tab}
          onChange={setTab}
        />
      </header>

      {error && <div className="error">{error}</div>}

      {tab === "jobs" && (
        <div className="stack fade-in" style={{ gap: 16 }}>
          <div className="cw-toolbar">
            <div className="cw-search-wrap">
              <svg className="cw-search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                className="cw-search-input"
                placeholder="Search title, company, or skill..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="cw-filter-pills" role="group" aria-label="Filter by job type">
              {TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`cw-type-pill ${typeFilter === opt.id ? "active" : ""}`}
                  onClick={() => setTypeFilter(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
              {(q || typeFilter !== "all") && (
                <button
                  type="button"
                  className="btn ghost small-btn"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("all");
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="cw-jobs-grid">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          ) : visible.length === 0 ? (
            <div className="cw-empty">
              <strong style={{ fontSize: "0.96rem" }}>No matching roles</strong>
              <p className="muted small" style={{ margin: 0 }}>
                Adjust your search keywords or clear the role filter.
              </p>
              <button
                type="button"
                className="btn ghost small-btn"
                onClick={() => {
                  setSearch("");
                  setTypeFilter("all");
                }}
              >
                Show all jobs
              </button>
            </div>
          ) : (
            <div className="cw-jobs-grid">
              {visible.map((job) => (
                <article className="cw-job-card" key={job._id}>
                  <div className="cw-job-head">
                    <div className="cw-co-avatar" aria-hidden="true">
                      {(job.company || "V").trim().charAt(0).toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h3 className="cw-job-title">
                        <Link to={`/jobs/${job._id}`}>{job.title}</Link>
                      </h3>
                      <div className="cw-job-meta">
                        <span style={{ fontWeight: 500, color: "var(--text)" }}>{job.company}</span>
                        {job.companyVerified && (
                          <span style={{ color: "var(--ok)", fontWeight: 500 }}>Verified</span>
                        )}
                        {job.sebRequired && (
                          <span style={{ color: "var(--accent)", fontWeight: 500 }}>SEB</span>
                        )}
                        <span>{job.location}</span>
                        <span style={{ textTransform: "capitalize" }}>{job.jobType}</span>
                      </div>
                    </div>
                  </div>

                  <p className="cw-job-desc">{job.description}</p>

                  <div className="cw-skill-line">
                    <span className="cw-skill-chip">{EXPERIENCE_LABEL[job.experience] || job.experience}</span>
                    {job.salary && <span className="cw-skill-chip">{job.salary}</span>}
                    {(job.skills || []).slice(0, 3).map((s) => (
                      <span className="cw-skill-chip" key={s}>{s}</span>
                    ))}
                    {(job.skills || []).length > 3 && (
                      <span className="muted" style={{ fontSize: "0.75rem" }}>+{job.skills.length - 3}</span>
                    )}
                  </div>

                  <div className="cw-job-foot">
                    {jobAction(job)}
                    <Link className="btn ghost small-btn" to={`/jobs/${job._id}`}>
                      Details
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "applications" && (
        <div className="stack fade-in" style={{ gap: 14 }}>
          {apps.length === 0 ? (
            <div className="cw-empty">
              <strong style={{ fontSize: "0.96rem" }}>No applications yet</strong>
              <p className="muted small" style={{ margin: 0 }}>
                Apply to an open role to run ATS matching and unlock your interview.
              </p>
              <button type="button" className="btn small-btn" onClick={() => setTab("jobs")}>
                Browse jobs
              </button>
            </div>
          ) : (
            <div className="cw-list-box">
              {apps.map((a) => {
                const score = Math.max(0, Math.min(100, Number(a.match?.score ?? 0)));
                return (
                  <div className="cw-list-row" key={a._id}>
                    <div style={{ flex: 1, minWidth: 240 }}>
                      <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.96rem" }}>{a.job?.title || "Job removed"}</strong>
                        <span className="muted small" style={{ margin: 0 }}>{a.job?.company}</span>
                        <span className="cw-status-inline">
                          <span className={`cw-dot ${STATUS_TONE[a.status] || ""}`} />
                          {STATUS_LABEL[a.status] || a.status}
                        </span>
                      </div>
                      <div className="row" style={{ gap: 14, alignItems: "center", marginTop: 7, flexWrap: "wrap" }}>
                        <span className="cw-ats-bar">
                          <span className="cw-ats-track" aria-hidden="true">
                            <span className="cw-ats-fill" style={{ width: `${score}%` }} />
                          </span>
                          <span>{score}% ATS</span>
                        </span>
                        <span className="muted small" style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>
                          Applied {dateOf(a.createdAt)}
                        </span>
                        {(a.retakeCount > 0 || a.interviewProgress) && (
                          <span className="muted small" style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>
                            Attempt {(a.retakeCount || 0) + 1}/4
                            {a.interviewProgress
                              ? ` · ${a.interviewProgress.answeredCount}/${a.interviewProgress.totalCount} Qs`
                              : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="actions" style={{ margin: 0 }}>
                      {a.status === "eligible" &&
                        a.job &&
                        a.job.status !== "closed" &&
                        (!a.job.deadline || new Date(a.job.deadline) >= new Date()) &&
                        (isMobile ? (
                          <span className="cw-status-inline"><span className="cw-dot warn" />Desktop only</span>
                        ) : (
                          <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview</Link>
                        ))}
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
                      {a.status !== "eligible" && a.interview && (
                        <>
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
                                Report issue
                              </button>
                            )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "practice" && (
        <form className="fade-in" onSubmit={startPractice}>
          <div className="cw-practice-grid">
            <div className="cw-practice-card">
              <div>
                <h3 style={{ margin: "0 0 4px", fontSize: "1.1rem" }}>Practice Studio</h3>
                <p className="muted small" style={{ margin: 0 }}>
                  Configure a solo mock voice interview. Feedback and ideal answers unlock immediately.
                </p>
              </div>

              <div className="cw-preset-row">
                <span className="muted small" style={{ marginRight: 4, fontSize: "0.78rem" }}>Presets:</span>
                {PRACTICE_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="cw-preset-btn"
                    onClick={() =>
                      setPractice((prev) => ({
                        ...prev,
                        role: p.role,
                        experience: p.experience,
                        skills: p.skills,
                        rounds: p.rounds,
                      }))
                    }
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="two-col">
                <div className="cw-field">
                  <label htmlFor="practice-role">Target role</label>
                  <input
                    id="practice-role"
                    style={{ marginBottom: 0 }}
                    placeholder="e.g. Frontend Developer"
                    value={practice.role}
                    onChange={(e) => setPractice({ ...practice, role: e.target.value })}
                    required
                  />
                </div>
                <div className="cw-field">
                  <label htmlFor="practice-exp">Experience level</label>
                  <select
                    id="practice-exp"
                    style={{ marginBottom: 0 }}
                    value={practice.experience}
                    onChange={(e) => setPractice({ ...practice, experience: e.target.value })}
                  >
                    {Object.entries(EXPERIENCE_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cw-field">
                <label htmlFor="practice-skills">Focus skills (optional)</label>
                <input
                  id="practice-skills"
                  style={{ marginBottom: 0 }}
                  placeholder="React, System Design, SQL"
                  value={practice.skills}
                  onChange={(e) => setPractice({ ...practice, skills: e.target.value })}
                />
              </div>

              <div className="cw-field">
                <label htmlFor="practice-jd">Job description (optional)</label>
                <textarea
                  id="practice-jd"
                  style={{ marginBottom: 0 }}
                  rows={3}
                  placeholder="Paste a role description to tailor questions..."
                  value={practice.description}
                  onChange={(e) => setPractice({ ...practice, description: e.target.value })}
                />
              </div>

              <div className="cw-field">
                <label>Rounds</label>
                <div className="cw-round-cards">
                  {ROUND_INFO.map((r) => {
                    const active = practice.rounds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`cw-round-tile ${active ? "active" : ""}`}
                        onClick={() => togglePracticeRound(r.id)}
                      >
                        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                          <strong style={{ fontSize: "0.85rem" }}>{r.title}</strong>
                          <span className="cw-check-sq" aria-hidden="true">
                            {active && (
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            )}
                          </span>
                        </div>
                        <span className="muted" style={{ fontSize: "0.75rem", lineHeight: 1.35 }}>
                          {r.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="cw-field">
                <label>Length mode</label>
                <div className="cw-seg" role="group" aria-label="Session length mode">
                  <button
                    type="button"
                    className={practice.mode === "dynamic" ? "active" : ""}
                    onClick={() => setPractice({ ...practice, mode: "dynamic" })}
                  >
                    Dynamic adaptive
                  </button>
                  <button
                    type="button"
                    className={practice.mode === "fixed" ? "active" : ""}
                    onClick={() => setPractice({ ...practice, mode: "fixed" })}
                  >
                    Fixed length
                  </button>
                </div>
              </div>
            </div>

            <aside className="cw-practice-aside">
              <div>
                <span className="muted small" style={{ fontSize: "0.76rem", fontWeight: 600 }}>Session Brief</span>
                <h3 style={{ margin: "4px 0 4px", fontSize: "1.12rem" }}>
                  {practice.role.trim() || "Custom Mock Interview"}
                </h3>
                <p className="muted small" style={{ margin: 0 }}>
                  Voice-led practice session with per-question scorecards.
                </p>
              </div>

              <div>
                <div className="cw-aside-row">
                  <span className="muted">Experience</span>
                  <strong>{EXPERIENCE_LABEL[practice.experience]}</strong>
                </div>
                <div className="cw-aside-row">
                  <span className="muted">Rounds</span>
                  <strong>{practice.rounds.length ? practice.rounds.map((r) => r.toUpperCase()).join(", ") : "None"}</strong>
                </div>
                <div className="cw-aside-row">
                  <span className="muted">Estimated time</span>
                  <strong style={{ fontVariantNumeric: "tabular-nums" }}>~{estMinutes} min</strong>
                </div>
                <div className="cw-aside-row">
                  <span className="muted">Proctoring</span>
                  <strong style={{ color: "var(--ok)" }}>Disabled</strong>
                </div>
              </div>

              {isMobile && (
                <div className="error" style={{ margin: 0 }}>
                  Use a desktop or laptop browser to run Practice Studio.
                </div>
              )}

              <button className="btn" style={{ width: "100%" }} disabled={practiceBusy || isMobile}>
                {practiceBusy ? "Preparing questions..." : "Start practice interview"}
              </button>
            </aside>
          </div>
        </form>
      )}

      {tab === "history" && (
        <div className="stack fade-in" style={{ gap: 14 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="muted small" style={{ margin: 0 }}>
              Your interview history
            </span>
            {history.length > 0 && (
              <button className="btn ghost small-btn" onClick={clearAll}>Clear history</button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="cw-empty">
              <strong style={{ fontSize: "0.96rem" }}>No interviews recorded yet</strong>
              <p className="muted small" style={{ margin: 0 }}>
                Complete a mock interview or company assessment to view it here.
              </p>
              <button type="button" className="btn small-btn" onClick={() => setTab("practice")}>
                Open Practice Studio
              </button>
            </div>
          ) : (
            <div className="cw-list-box">
              {history.map((i) => {
                const targetUrl =
                  i.status === "completed"
                    ? `/interview/${i._id}/report${i.isTestMode ? "?test=1" : ""}`
                    : !i.isPractice || i.isTestMode
                    ? `/lobby/interview/${i._id}${i.isTestMode ? "?test=1" : ""}`
                    : `/interview/${i._id}`;
                const dotTone =
                  i.status === "completed" ? (i.canViewReport ? "ok" : "accent") : "warn";
                return (
                  <div className="cw-list-row" key={i._id}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <Link to={targetUrl} style={{ fontWeight: 600, fontSize: "0.96rem", color: "var(--text)", textDecoration: "none" }}>
                          {i.role}
                        </Link>
                        <span className="cw-skill-chip">{i.isPractice ? "Practice" : "Company"}</span>
                        {i.experience && <span className="cw-skill-chip">{EXPERIENCE_LABEL[i.experience]}</span>}
                      </div>
                      <div className="row" style={{ gap: 12, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
                        <span className="muted small" style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>
                          {dateTimeOf(i.createdAt)}
                        </span>
                        <span className="cw-status-inline">
                          <span className={`cw-dot ${dotTone}`} />
                          {i.status === "completed"
                            ? i.canViewReport
                              ? "Report unlocked"
                              : "Under recruiter review"
                            : "In progress"}
                        </span>
                      </div>
                    </div>

                    <div className="actions" style={{ margin: 0 }}>
                      <Link className="btn small-btn" to={targetUrl}>
                        {i.status === "completed"
                          ? i.canViewReport
                            ? "View report"
                            : "View status"
                          : "Continue"}
                      </Link>
                      <button className="btn ghost small-btn" onClick={() => removeOne(i)}>Remove</button>
                    </div>
                  </div>
                );
              })}
            </div>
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
