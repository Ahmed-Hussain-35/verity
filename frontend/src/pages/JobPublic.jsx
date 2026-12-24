import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import Topbar from "../components/Topbar";
import ApplyModal from "../components/ApplyModal";

const ROUND_LABEL = { hr: "HR", technical: "Technical", behavioral: "Behavioral" };

export default function JobPublic() {
  const { idOrCode } = useParams();
  const { user } = useAuth();
  const [job, setJob] = useState(null);
  const [myApp, setMyApp] = useState(null);
  const [showApply, setShowApply] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api(`/api/jobs/public/${encodeURIComponent(idOrCode)}`)
      .then(setJob)
      .catch((e) => setError(e.message));
  }, [idOrCode]);

  const loadMine = () => {
    if (user?.role === "candidate" && job?._id) {
      api("/api/applications/mine")
        .then((apps) => setMyApp(apps.find((a) => a.job?._id === job._id) || null))
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadMine();
  }, [user?.role, job?._id]);

  if (error) {
    return (
      <div className="page">
        <div className="error">{error}</div>
        <Link className="btn ghost" to="/">Back to home</Link>
      </div>
    );
  }
  if (!job) return <p className="muted center">Loading job...</p>;

  return (
    <div className="page">
      {user ? (
        <Topbar />
      ) : (
        <header className="topbar">
          <Link className="brand" to="/" style={{ textDecoration: "none" }}>Verity</Link>
          <div className="topbar-right">
            <Link className="btn ghost small-btn" to={`/login?next=/jobs/${job._id}`}>Sign in</Link>
            <Link className="btn small-btn" to={`/login?mode=register&next=/jobs/${job._id}`}>Create account</Link>
          </div>
        </header>
      )}

      <div className="card stack">
        <Link className="muted small" to="/">← Back to {user ? "dashboard" : "home"}</Link>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h1 style={{ margin: "0 0 4px" }}>{job.title}</h1>
            <div className="muted">
              {job.company} · {job.location} · {job.jobType}
            </div>
          </div>
          {job.joinCode && <span className="chip accent">Code: {job.joinCode}</span>}
        </div>

        <div className="chips" style={{ margin: 0 }}>
          <span className="tag">Experience: {job.experience}</span>
          <span className="tag">Match cutoff: {job.atsCutoff}%</span>
          {job.minCgpa != null && <span className="tag">Min CGPA: {job.minCgpa}</span>}
          {job.salary && <span className="tag">{job.salary}</span>}
          {job.openings > 1 && <span className="tag">{job.openings} openings</span>}
          <span className="tag">
            Rounds: {(job.interview?.rounds || []).map((r) => ROUND_LABEL[r] || r).join(" + ")} ({job.interview?.mode})
          </span>
        </div>

        <div>
          <div className="round-title" style={{ marginTop: 4 }}>About this role</div>
          <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{job.description}</p>
        </div>

        {job.responsibilities && (
          <div>
            <div className="round-title">Responsibilities</div>
            <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{job.responsibilities}</p>
          </div>
        )}

        {job.requirements && (
          <div>
            <div className="round-title">Requirements</div>
            <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{job.requirements}</p>
          </div>
        )}

        <div>
          <div className="round-title">Required skills</div>
          <div className="chips" style={{ margin: "6px 0 0" }}>
            {(job.skills || []).map((s) => (
              <span className="chip" key={s}>{s}</span>
            ))}
          </div>
        </div>

        <div className="actions" style={{ marginTop: 8 }}>
          {!user ? (
            <Link className="btn" to={`/login?mode=register&next=/jobs/${job._id}`}>
              Sign up / Log in to apply
            </Link>
          ) : user.role === "candidate" ? (
            myApp?.status === "eligible" ? (
              <Link className="btn" to={`/lobby/${myApp._id}`}>Start interview</Link>
            ) : myApp && myApp.status !== "resume_rejected" ? (
              <span className="chip ok">Already applied ({myApp.status})</span>
            ) : (
              <button className="btn" onClick={() => setShowApply(true)}>
                {myApp?.status === "resume_rejected" ? "Apply with updated resume" : "Apply now"}
              </button>
            )
          ) : (
            <Link className="btn ghost" to="/">Manage in recruiter dashboard</Link>
          )}
        </div>
      </div>

      {showApply && (
        <ApplyModal
          job={job}
          onClose={() => {
            setShowApply(false);
            loadMine();
          }}
        />
      )}
    </div>
  );
}
