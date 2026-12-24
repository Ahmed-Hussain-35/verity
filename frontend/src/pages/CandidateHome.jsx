import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import { api } from "../api";
import Topbar from "../components/Topbar";
import ApplyModal from "../components/ApplyModal";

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
  const { logout } = useAuth();
  const { confirm, promptModal, toast } = useUI();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [apps, setApps] = useState([]);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState("");
  const [applyJob, setApplyJob] = useState(null);
  const [showPractice, setShowPractice] = useState(false);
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
    api("/api/jobs").then(setJobs).catch(() => {});
    loadHistory();
    loadApps();
  }, []);

  const appByJob = {};
  apps.forEach((a) => {
    if (a.job) appByJob[a.job._id] = a;
  });

  const q = search.trim().toLowerCase();
  const visible = jobs.filter(
    (j) =>
      !q ||
      j.title.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      j.skills.some((s) => s.toLowerCase().includes(q))
  );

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

  async function deleteAccount() {
    const typed = await promptModal({
      title: "Delete account permanently",
      message: "This permanently deletes your account, applications, resumes, and interview history.\n\nType DELETE to confirm.",
      placeholder: "Type DELETE",
      matchText: "DELETE",
      confirmText: "Delete account",
      danger: true,
    });
    if (typed !== "DELETE") return;
    try {
      await api("/api/auth/me", { method: "DELETE" });
      toast("Account deleted", "info");
      logout();
      navigate("/login");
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
      return <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview</Link>;
    return <span className="chip">Applied</span>;
  }

  return (
    <div className="page">
      <Topbar />

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Open jobs</h2>
            <div className="muted small" style={{ margin: 0 }}>
              Apply with your resume to unlock company AI interviews, or run a solo practice session.
            </div>
          </div>
          <button className="btn ghost small-btn" onClick={() => setShowPractice((v) => !v)}>
            {showPractice ? "Close practice" : "Practice interview"}
          </button>
        </div>

        {showPractice && (
          <form className="stack" style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--border)" }} onSubmit={startPractice}>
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
              rows={3}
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
            <button className="btn" disabled={practiceBusy}>
              {practiceBusy ? "Preparing practice questions..." : "Start practice interview"}
            </button>
          </form>
        )}

        <form
          className="row"
          style={{ marginTop: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (joinCode.trim()) navigate(`/jobs/${encodeURIComponent(joinCode.trim())}`);
          }}
        >
          <input
            placeholder="Join by job code (e.g. VRT-A1B2)"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
          />
          <button className="btn ghost small-btn" type="submit">Open code</button>
        </form>

        <input
          placeholder="Search by title, company or skill"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ marginTop: 12, marginBottom: 16 }}
        />
        {visible.length === 0 && <p className="muted">No open jobs right now.</p>}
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
                {job.skills.slice(0, 4).map((s) => (
                  <span className="tag" key={s}>{s}</span>
                ))}
              </div>
              <div>{jobAction(job)}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Your applications</h3>
        {apps.length === 0 && <p className="muted">You have not applied to any job yet.</p>}
        {apps.map((a) => (
          <div className="history-row" key={a._id}>
            <div style={{ flex: 1 }}>
              <div>
                {a.job?.title || "Job removed"}{" "}
                <span className="muted small"> {a.job?.company}</span>
              </div>
              <div className="muted small">
                {STATUS_LABEL[a.status]} · resume match {a.match?.score ?? 0}% · {dateOf(a.createdAt)}
              </div>
            </div>
            {a.status === "eligible" && (
              <Link className="btn small-btn" to={`/lobby/${a._id}`}>Start interview</Link>
            )}
            {a.status !== "eligible" && a.interview && (
              <Link className="btn ghost small-btn" to={`/interview/${a.interview}/report`}>
                {a.job?.showCandidateReport ? "View report" : "View status"}
              </Link>
            )}
          </div>
        ))}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>Your interview history</h3>
          {history.length > 0 && (
            <button className="btn ghost small-btn" onClick={clearAll}>Clear history</button>
          )}
        </div>
        {error && <div className="error" style={{ marginTop: 12 }}>{error}</div>}
        {history.length === 0 && <p className="muted">No interviews yet.</p>}
        {history.map((i) => (
          <div className="history-row" key={i._id}>
            <Link
              to={i.status === "completed" ? `/interview/${i._id}/report` : `/interview/${i._id}`}
            >
              <div>
                {i.role}{" "}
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
        ))}
      </div>

      <div className="card danger-zone">
        <h3 style={{ marginTop: 0 }}>Delete account</h3>
        <p className="muted small">
          Removes your account, all interviews and all your data. This cannot be undone.
        </p>
        <button className="btn danger small-btn" onClick={deleteAccount}>Delete my account</button>
      </div>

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