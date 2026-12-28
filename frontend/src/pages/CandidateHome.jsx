import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useUI } from "../UIContext";
import { api } from "../api";
import Topbar from "../components/Topbar";
import ApplyModal from "../components/ApplyModal";
import { useIsMobile } from "../utils/device";

const EXPERIENCE_LABEL = {
  fresher: "Fresher (0 yrs)",
  "1-3": "1-3 years",
  "3-5": "3-5 years",
  "5+": "5+ years",
};

const STATUS_LABEL = {
  resume_rejected: "Resume did not match",
  eligible: "Eligible",
  interviewed: "Interview completed",
  shortlisted: "Shortlisted",
  rejected: "Not selected",
};

export default function CandidateHome() {
  const { confirm, toast } = useUI();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [tab, setTab] = useState("jobs"); // jobs | applications | practice | history
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState([]);
  const [apps, setApps] = useState([]);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [joinCode, setJoinCode] = useState("");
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

  const loadHistory = () => api("/api/interviews").then(setHistory).catch(() => {});
  const loadApps = () => api("/api/applications/mine").then(setApps).catch(() => {});

  useEffect(() => {
    Promise.all([
      api("/api/jobs").then(setJobs).catch(() => {}),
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
    return <span className="chip">Applied</span>;
  }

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
          <div className="tab-strip">
            <button type="button" className={`tab-btn ${tab === "jobs" ? "active" : ""}`} onClick={() => setTab("jobs")}>
              Browse Jobs ({jobs.length})
            </button>
            <button type="button" className={`tab-btn ${tab === "applications" ? "active" : ""}`} onClick={() => setTab("applications")}>
              Applications ({apps.length})
            </button>
            <button type="button" className={`tab-btn ${tab === "practice" ? "active" : ""}`} onClick={() => setTab("practice")}>
              Practice Studio
            </button>
            <button type="button" className={`tab-btn ${tab === "history" ? "active" : ""}`} onClick={() => setTab("history")}>
              History ({history.length})
            </button>
          </div>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      {tab === "jobs" && (
        <div className="card glass-card stack fade-in">
          <div className="two-col">
            <input
              placeholder="Search by title, company, or skill"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="row">
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="all">All job types</option>
                <option value="full-time">Full-time</option>
                <option value="internship">Internship</option>
                <option value="part-time">Part-time</option>
                <option value="contract">Contract</option>
              </select>
              <form
                className="row"
                style={{ flex: 1 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim()) navigate(`/jobs/${encodeURIComponent(joinCode.trim())}`);
                }}
              >
                <input
                  placeholder="Join code (e.g. VRT-A1B2)"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button className="btn ghost small-btn" type="submit">Go</button>
              </form>
            </div>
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
                    {job.company} · {job.location} · {job.jobType}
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
              <div className="history-row" key={a._id}>
                <div style={{ flex: 1 }}>
                  <div>
                    <strong>{a.job?.title || "Job removed"}</strong>{" "}
                    <span className="muted small">{a.job?.company}</span>
                  </div>
                  <div className="muted small">
                    {STATUS_LABEL[a.status]} · resume match {a.match?.score ?? 0}% · {dateOf(a.createdAt)}
                  </div>
                </div>
                {a.status === "eligible" && (
                  isMobile ? (
                    <span className="chip warn">Interview on desktop</span>
                  ) : (
                    <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview</Link>
                  )
                )}
                {a.status !== "eligible" && a.interview && (
                  <Link className="btn ghost small-btn" to={`/interview/${a.interview}/report`}>
                    {a.job?.showCandidateReport ? "View report" : "View status"}
                  </Link>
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
                  to={i.status === "completed" ? `/interview/${i._id}/report` : `/interview/${i._id}`}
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
