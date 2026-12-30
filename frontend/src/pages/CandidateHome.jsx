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

const TYPE_OPTIONS = [
  { id: "all", label: "All roles" },
  { id: "full-time", label: "Full-time" },
  { id: "internship", label: "Internship" },
  { id: "part-time", label: "Part-time" },
  { id: "contract", label: "Contract" },
];

const ROUND_INFO = [
  { id: "hr", title: "HR Round", desc: "Background, motivation & communication" },
  { id: "technical", title: "Technical", desc: "Core concepts + live code scratchpad" },
  { id: "behavioral", title: "Behavioral", desc: "Ownership, teamwork & conflict cases" },
];

const PRACTICE_PRESETS = [
  {
    label: "Frontend React",
    role: "Frontend Developer",
    experience: "1-3",
    skills: "React, TypeScript, CSS, Browser Performance",
    rounds: ["hr", "technical", "behavioral"],
  },
  {
    label: "Backend Node.js",
    role: "Backend Engineer",
    experience: "1-3",
    skills: "Node.js, Express, MongoDB, REST APIs, System Design",
    rounds: ["hr", "technical", "behavioral"],
  },
  {
    label: "Full-Stack Fresher",
    role: "Full-Stack Software Engineer",
    experience: "fresher",
    skills: "JavaScript, React, SQL, Data Structures",
    rounds: ["hr", "technical"],
  },
  {
    label: "Data / ML",
    role: "Machine Learning Engineer",
    experience: "1-3",
    skills: "Python, PyTorch, SQL, Model Evaluation",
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
      j.title.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      j.skills.some((s) => s.toLowerCase().includes(q))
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
      return <button className="btn small-btn" onClick={() => setApplyJob(job)}>Apply now</button>;
    if (a.status === "resume_rejected")
      return <button className="btn ghost small-btn" onClick={() => setApplyJob(job)}>Re-apply</button>;
    if (a.status === "eligible")
      return isMobile ? (
        <span className="chip warn">Interview on desktop</span>
      ) : (
        <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview →</Link>
      );
    return (
      <span className={`chip ${STATUS_CHIP[a.status] || ""}`}>
        {STATUS_LABEL[a.status] || "Applied"}
      </span>
    );
  }

  const readyInterviews = apps.filter((a) => a.status === "eligible").length;
  const practiceCount = history.filter((h) => h.isPractice).length;
  const estMinutes = practice.rounds.length * (practice.mode === "fixed" ? 7 : 5);

  return (
    <div className="page page-wide cw-shell">
      <Topbar />

      <section className="cw-hero">
        <div className="cw-hero-top">
          <div>
            <span className="kicker">Candidate Workspace</span>
            <h2 style={{ margin: "4px 0 4px", fontSize: "1.65rem" }}>Your Hiring &amp; Practice Hub</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Explore verified roles, track ATS application decisions, sharpen skills in AI Practice Studio, and review scorecards.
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

        <div className="cw-kpis">
          <div className="cw-kpi">
            <span className="cw-kpi-label">Open Roles</span>
            <span className="cw-kpi-val">{jobs.length}</span>
          </div>
          <div className="cw-kpi">
            <span className="cw-kpi-label">Submitted Apps</span>
            <span className="cw-kpi-val">{apps.length}</span>
          </div>
          <div className="cw-kpi">
            <span className="cw-kpi-label">Ready for Interview</span>
            <span className="cw-kpi-val" style={{ color: readyInterviews > 0 ? "var(--ok)" : "var(--text)" }}>
              {readyInterviews}
            </span>
          </div>
          <div className="cw-kpi">
            <span className="cw-kpi-label">Practice Sessions</span>
            <span className="cw-kpi-val">{practiceCount}</span>
          </div>
        </div>
      </section>

      {error && <div className="error">{error}</div>}

      {tab === "jobs" && (
        <div className="cw-panel stack fade-in">
          <div className="cw-toolbar">
            <div className="cw-search-row">
              <div className="cw-search-wrap">
                <svg className="cw-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  className="cw-search-input"
                  placeholder="Search open roles by title, company, or skill (e.g. React, Python)..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <span className="muted small" style={{ margin: 0 }}>
                Showing {visible.length} of {jobs.length}
              </span>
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
                  Reset filters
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
              <strong style={{ fontSize: "1rem" }}>No matching open roles</strong>
              <p className="muted small" style={{ margin: 0 }}>
                Try another skill keyword or reset your filters to view all open positions.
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
                <div className="cw-job-card" key={job._id}>
                  <div className="cw-job-head">
                    <div className="cw-co-avatar" aria-hidden="true">
                      {(job.company || "V").trim().charAt(0).toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h3 className="cw-job-title">
                        <Link to={`/jobs/${job._id}`}>{job.title}</Link>
                      </h3>
                      <div className="cw-job-meta">
                        <span style={{ fontWeight: 600, color: "var(--text)" }}>{job.company}</span>
                        {job.companyVerified && (
                          <span className="chip ok" style={{ padding: "1px 7px", fontSize: "0.7rem" }}>
                            ✓ Verified
                          </span>
                        )}
                        {job.sebRequired && (
                          <span className="chip accent" style={{ padding: "1px 7px", fontSize: "0.7rem" }}>
                            SEB
                          </span>
                        )}
                        <span>· {job.location}</span>
                        <span>· {job.jobType}</span>
                      </div>
                    </div>
                  </div>

                  <p className="cw-job-desc">{job.description}</p>

                  <div className="chips" style={{ margin: 0 }}>
                    <span className="tag">{EXPERIENCE_LABEL[job.experience]}</span>
                    {job.salary && <span className="tag">{job.salary}</span>}
                    {job.skills.slice(0, 3).map((s) => (
                      <span className="tag" key={s}>{s}</span>
                    ))}
                    {job.skills.length > 3 && (
                      <span className="tag">+{job.skills.length - 3}</span>
                    )}
                  </div>

                  <div className="cw-job-foot">
                    {jobAction(job)}
                    <Link className="btn ghost small-btn" to={`/jobs/${job._id}`}>
                      View details →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "applications" && (
        <div className="cw-panel stack fade-in">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h3 style={{ margin: "0 0 2px" }}>Your Applications</h3>
              <p className="muted small" style={{ margin: 0 }}>
                Track ATS matching scores, interview invites, and completed round submissions.
              </p>
            </div>
            <button type="button" className="btn ghost small-btn" onClick={() => setTab("jobs")}>
              Browse more roles →
            </button>
          </div>

          {apps.length === 0 ? (
            <div className="cw-empty">
              <strong style={{ fontSize: "1rem" }}>No applications submitted yet</strong>
              <p className="muted small" style={{ margin: 0 }}>
                Upload your résumé to an open role to run instant ATS screening and unlock your interview.
              </p>
              <button type="button" className="btn small-btn" onClick={() => setTab("jobs")}>
                Browse open jobs →
              </button>
            </div>
          ) : (
            <div className="cw-list">
              {apps.map((a) => {
                const tone =
                  a.status === "eligible" || a.status === "shortlisted"
                    ? "tone-ok"
                    : a.status === "interviewed"
                    ? "tone-accent"
                    : "tone-warn";
                return (
                  <div className={`cw-row-card ${tone}`} key={a._id}>
                    <div style={{ flex: 1, minWidth: 240 }}>
                      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "1rem" }}>{a.job?.title || "Job removed"}</strong>
                        <span className="muted small" style={{ margin: 0 }}>{a.job?.company}</span>
                        <span className={`chip ${STATUS_CHIP[a.status] || ""}`}>
                          {STATUS_LABEL[a.status] || a.status}
                        </span>
                      </div>
                      <div className="row" style={{ gap: 10, alignItems: "center", marginTop: 7, flexWrap: "wrap" }}>
                        <span className="cw-match-pill">ATS Match {a.match?.score ?? 0}%</span>
                        <span className="muted small" style={{ margin: 0 }}>Applied {dateOf(a.createdAt)}</span>
                        {(a.retakeCount > 0 || a.interviewProgress) && (
                          <span className="muted small" style={{ margin: 0 }}>
                            · Attempt {(a.retakeCount || 0) + 1} / 4
                            {a.interviewProgress
                              ? ` (${a.interviewProgress.answeredCount}/${a.interviewProgress.totalCount} Qs)`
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
                          <span className="chip warn">Interview on desktop</span>
                        ) : (
                          <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview →</Link>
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
                            {a.job?.showCandidateReport ? "View report →" : "View status"}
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
        <form className="cw-panel fade-in" onSubmit={startPractice}>
          <div className="cw-practice-grid">
            <div className="cw-practice-form">
              <div>
                <h3 style={{ margin: "0 0 4px" }}>AI Practice Studio</h3>
                <p className="muted small" style={{ margin: 0 }}>
                  Simulate realistic voice interviews tailored to your target role. No proctoring pressure — full AI feedback and ideal answers unlock right after.
                </p>
              </div>

              <div>
                <div className="muted small" style={{ marginBottom: 7, fontWeight: 600 }}>Quick presets</div>
                <div className="cw-preset-row">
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
                      + {p.label}
                    </button>
                  ))}
                </div>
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
                <label htmlFor="practice-skills">Focus skills / stack (optional)</label>
                <input
                  id="practice-skills"
                  style={{ marginBottom: 0 }}
                  placeholder="Comma-separated (e.g. React, System Design, SQL)"
                  value={practice.skills}
                  onChange={(e) => setPractice({ ...practice, skills: e.target.value })}
                />
              </div>

              <div className="cw-field">
                <label htmlFor="practice-jd">Target job description (optional)</label>
                <textarea
                  id="practice-jd"
                  style={{ marginBottom: 0 }}
                  rows={3}
                  placeholder="Paste a real JD snippet to practice company-specific questions..."
                  value={practice.description}
                  onChange={(e) => setPractice({ ...practice, description: e.target.value })}
                />
              </div>

              <div className="cw-field">
                <label>Interview rounds</label>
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
                          <strong style={{ fontSize: "0.86rem", color: active ? "var(--accent)" : "var(--text)" }}>
                            {r.title}
                          </strong>
                          <span style={{ fontSize: "0.78rem", color: active ? "var(--accent)" : "var(--subtle)" }}>
                            {active ? "✓" : "○"}
                          </span>
                        </div>
                        <span className="muted small" style={{ margin: 0, fontSize: "0.75rem", lineHeight: 1.35 }}>
                          {r.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="cw-field">
                <label>Session pacing</label>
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
                <span className="chip" style={{ background: "rgba(129, 140, 248, 0.22)", borderColor: "rgba(129, 140, 248, 0.45)", color: "#e0e7ff" }}>
                  Solo Voice Coach
                </span>
                <h3 style={{ color: "#ffffff", margin: "10px 0 4px", fontSize: "1.2rem" }}>
                  {practice.role.trim() || "Custom Mock Interview"}
                </h3>
                <p style={{ margin: 0, fontSize: "0.83rem", color: "#cbd5e1" }}>
                  Interactive voice prompts with instant rubric scoring and ideal model answers.
                </p>
              </div>

              <div className="stack" style={{ gap: 8 }}>
                <div className="cw-aside-row">
                  <span style={{ color: "#94a3b8" }}>Level</span>
                  <strong>{EXPERIENCE_LABEL[practice.experience]}</strong>
                </div>
                <div className="cw-aside-row">
                  <span style={{ color: "#94a3b8" }}>Selected rounds</span>
                  <strong>{practice.rounds.length ? practice.rounds.map((r) => r.toUpperCase()).join(" · ") : "None"}</strong>
                </div>
                <div className="cw-aside-row">
                  <span style={{ color: "#94a3b8" }}>Mode &amp; est. time</span>
                  <strong>{practice.mode === "dynamic" ? "Adaptive" : "Fixed"} (~{estMinutes} min)</strong>
                </div>
                <div className="cw-aside-row">
                  <span style={{ color: "#94a3b8" }}>Proctoring lockdown</span>
                  <strong style={{ color: "#6ee7b7" }}>Off (Practice safe)</strong>
                </div>
              </div>

              {isMobile && (
                <div className="error" style={{ margin: 0 }}>
                  Interviews are blocked on phones. Use a laptop or desktop to launch Practice Studio.
                </div>
              )}

              <button
                className="btn lobby-start-btn preflight-cta-ready"
                disabled={practiceBusy || isMobile}
                style={{ marginTop: 4 }}
              >
                {practiceBusy ? "Generating tailored questions..." : "Launch Practice Interview →"}
              </button>
            </aside>
          </div>
        </form>
      )}

      {tab === "history" && (
        <div className="cw-panel stack fade-in">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h3 style={{ margin: "0 0 2px" }}>Your interview history</h3>
              <p className="muted small" style={{ margin: 0 }}>
                Review past mock sessions, resume in-progress interviews, or inspect unlocked reports.
              </p>
            </div>
            {history.length > 0 && (
              <button className="btn ghost small-btn" onClick={clearAll}>Clear history</button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="cw-empty">
              <strong style={{ fontSize: "1rem" }}>No interviews recorded yet</strong>
              <p className="muted small" style={{ margin: 0 }}>
                Start a solo mock session in Practice Studio or apply to an open job to see your timeline here.
              </p>
              <button type="button" className="btn small-btn" onClick={() => setTab("practice")}>
                Open Practice Studio →
              </button>
            </div>
          ) : (
            <div className="cw-list">
              {history.map((i) => {
                const targetUrl =
                  i.status === "completed"
                    ? `/interview/${i._id}/report`
                    : !i.isPractice || i.isTestMode
                    ? `/lobby/interview/${i._id}${i.isTestMode ? "?test=1" : ""}`
                    : `/interview/${i._id}`;
                const tone =
                  i.status === "completed"
                    ? i.canViewReport
                      ? "tone-ok"
                      : "tone-accent"
                    : "tone-warn";
                return (
                  <div className={`cw-row-card ${tone}`} key={i._id}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <Link to={targetUrl} style={{ fontWeight: 700, fontSize: "1rem", color: "var(--text)", textDecoration: "none" }}>
                          {i.role}
                        </Link>
                        {i.isPractice ? (
                          <span className="tag">Practice</span>
                        ) : (
                          <span className="chip accent" style={{ padding: "2px 8px", fontSize: "0.72rem" }}>Company</span>
                        )}
                        {i.experience && <span className="tag">{EXPERIENCE_LABEL[i.experience]}</span>}
                      </div>
                      <div className="row" style={{ gap: 10, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
                        <span className="muted small" style={{ margin: 0 }}>{dateTimeOf(i.createdAt)}</span>
                        <span className={`chip ${i.status === "completed" ? (i.canViewReport ? "ok" : "accent") : "warn"}`}>
                          {i.status === "completed"
                            ? i.canViewReport
                              ? "Completed · Report unlocked"
                              : "Submitted · Under recruiter review"
                            : "In progress"}
                        </span>
                      </div>
                    </div>

                    <div className="actions" style={{ margin: 0 }}>
                      <Link className="btn small-btn" to={targetUrl}>
                        {i.status === "completed"
                          ? i.canViewReport
                            ? "View Report →"
                            : "View Status"
                          : "Continue →"}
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
