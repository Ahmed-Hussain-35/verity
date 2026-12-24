import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";

export default function Landing() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api("/api/jobs/public")
      .then(setJobs)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function openCode(e) {
    e.preventDefault();
    const clean = code.trim();
    if (!clean) return;
    navigate(`/jobs/${encodeURIComponent(clean)}`);
  }

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand">Verity</span>
        <div className="topbar-right">
          <Link className="btn ghost small-btn" to="/login">Sign in</Link>
          <Link className="btn small-btn" to="/login?mode=register">Get started</Link>
        </div>
      </header>

      <section className="card hero-card">
        <div className="round-title" style={{ marginTop: 0 }}>AI Hiring & Interview Platform</div>
        <h1 className="hero-title">
          Screen resumes, run voice AI interviews, and review ranked scorecards in one place.
        </h1>
        <p className="muted hero-sub">
          Built for real initial and middle hiring rounds — resume skill matching, voice Q&A with silence auto-advance, browser-side integrity tracking, and evidence-backed recruiter scorecards.
        </p>
        <div className="actions" style={{ marginTop: 18 }}>
          <Link className="btn" to="/login?mode=register">Create free account</Link>
          <Link className="btn ghost" to="/login">Sign in</Link>
        </div>

        <form className="row" style={{ marginTop: 20 }} onSubmit={openCode}>
          <input
            placeholder="Have an interview join code? (e.g. VRT-A1B2)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="btn ghost small-btn" type="submit">Open job</button>
        </form>
      </section>

      <div className="two-col" style={{ marginBottom: 18 }}>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="round-title" style={{ marginTop: 0 }}>For Hiring Teams</div>
          <h3 style={{ margin: "0 0 8px" }}>Structured, ranked shortlists</h3>
          <ul className="rules">
            <li>Upload a JD PDF/Word file to auto-fill role, skills, and CGPA cutoffs.</li>
            <li>Every applicant gets a verified resume match, skill gap breakdown, and integrity score.</li>
            <li>Compare answers side-by-side with ideal responses, missed points, and CSV/PDF export.</li>
          </ul>
        </div>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="round-title" style={{ marginTop: 0 }}>For Candidates</div>
          <h3 style={{ margin: "0 0 8px" }}>Fair voice & practice interviews</h3>
          <ul className="rules">
            <li>Instant resume feedback before the interview, with missing skills highlighted clearly.</li>
            <li>Natural voice interviews tailored to your real projects — no repetitive questions.</li>
            <li>Solo Practice Mode to sharpen HR, Technical, and Behavioral rounds anytime.</li>
          </ul>
        </div>
      </div>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Open roles</h2>
          <Link className="muted small" to="/login?mode=register">Sign up to apply →</Link>
        </div>

        {loading && <p className="muted">Loading open positions...</p>}
        {!loading && jobs.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>No open roles right now. Recruiters can post one in under a minute.</p>
        )}
        <div className="job-grid">
          {jobs.slice(0, 6).map((job) => (
            <div className="job-card" key={job._id}>
              <h3>{job.title}</h3>
              <div className="muted small" style={{ margin: 0 }}>
                {job.company} · {job.location} · {job.jobType}
              </div>
              <p className="job-desc">{job.description}</p>
              <div className="chips" style={{ margin: 0 }}>
                {job.salary && <span className="tag">{job.salary}</span>}
                {(job.skills || []).slice(0, 3).map((s) => (
                  <span className="tag" key={s}>{s}</span>
                ))}
              </div>
              <div>
                <Link className="btn ghost small-btn" to={`/jobs/${job._id}`}>View role</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="muted small" style={{ textAlign: "center", paddingTop: 12 }}>
        Privacy first: browser proctoring sends timestamped integrity events only — never raw video.
      </footer>
    </div>
  );
}
