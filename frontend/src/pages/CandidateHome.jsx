import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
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
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [apps, setApps] = useState([]);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [applyJob, setApplyJob] = useState(null);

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

  async function removeOne(i) {
    if (!window.confirm("Remove this interview from your history? The company keeps its own record.")) return;
    try {
      await api(`/api/interviews/${i._id}`, { method: "DELETE" });
      loadHistory();
    } catch (e) {
      setError(e.message);
    }
  }

  async function clearAll() {
    if (!window.confirm("Clear your whole interview history? This cannot be undone.")) return;
    try {
      await api("/api/interviews", { method: "DELETE" });
      loadHistory();
    } catch (e) {
      setError(e.message);
    }
  }

  async function deleteAccount() {
    const typed = window.prompt(
      "This permanently deletes your account, your interview history and all your data.\n\nType DELETE to confirm."
    );
    if (typed !== "DELETE") return;
    try {
      await api("/api/auth/me", { method: "DELETE" });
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
        <h2 style={{ marginTop: 0 }}>Open jobs</h2>
        <input
          placeholder="Search by title, company or skill"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ marginBottom: 16 }}
        />
        {visible.length === 0 && <p className="muted">No open jobs right now.</p>}
        <div className="job-grid">
          {visible.map((job) => (
            <div className="job-card" key={job._id}>
              <h3>{job.title}</h3>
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
              <Link className="btn ghost small-btn" to={`/interview/${a.interview}/report`}>View report</Link>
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
                {i.experience && <span className="tag">{EXPERIENCE_LABEL[i.experience]}</span>}
                <span className="muted small"> {dateOf(i.createdAt)}</span>
              </div>
              <div className="muted small">
                {i.status === "completed" ? "Completed · view report" : "In progress · continue"}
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