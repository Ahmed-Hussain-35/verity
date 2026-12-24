import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import VerityLogo from "../components/Logo";
import ScoreRing from "../components/ScoreRing";

export default function Landing() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("companies");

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
    <div className="page page-wide">
      <header className="topbar sticky-nav">
        <Link className="row" to="/" style={{ alignItems: "center", gap: 10, textDecoration: "none" }}>
          <VerityLogo size={32} />
          <span className="brand">Verity</span>
        </Link>
        <div className="topbar-right">
          <a className="btn ghost small-btn" href="#how-it-works">How it works</a>
          <a className="btn ghost small-btn" href="#open-roles">Open roles</a>
          <Link className="btn ghost small-btn" to="/login">Sign in</Link>
          <Link className="btn small-btn" to="/login?mode=register">Get started</Link>
        </div>
      </header>

      <section className="card glass-card hero-grid fade-in">
        <div className="stack" style={{ gap: 16 }}>
          <div className="round-title" style={{ margin: 0 }}>AI Hiring &amp; Interview Platform</div>
          <h1 className="hero-title">
            Screen resumes, run voice AI interviews, and review ranked scorecards in one workspace.
          </h1>
          <p className="muted hero-sub">
            Built for real initial and middle hiring rounds — verified skill matching, voice Q&amp;A with silence auto-advance, browser-side iris &amp; phone proctoring, and evidence-backed scorecards.
          </p>
          <div className="actions">
            <Link className="btn" to="/login?mode=register">Create free account</Link>
            <Link className="btn ghost" to="/login">Sign in</Link>
          </div>
          <form className="row" onSubmit={openCode}>
            <input
              placeholder="Have a job join code? (e.g. VRT-A1B2)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button className="btn ghost small-btn" type="submit">Open job</button>
          </form>
        </div>

        <div className="preview-stage">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="chip ok">Proctoring Active</span>
            <span className="chip accent">Strong Hire</span>
          </div>
          <div className="row" style={{ justifyContent: "space-around", alignItems: "center", padding: "10px 0" }}>
            <ScoreRing value={92} max={100} label="Resume Match" />
            <ScoreRing value={4.4} max={5} suffix="/5" label="Interview Score" />
          </div>
          <div className="answer-box" style={{ margin: 0, fontSize: "0.82rem" }}>
            <span className="muted">AI Fit Remark:</span> Strong MERN stack projects verified in technical round; zero integrity flags recorded.
          </div>
        </div>
      </section>

      <section id="how-it-works" className="card glass-card stack fade-in">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>How Verity works</h2>
          <div className="tab-strip">
            <button
              type="button"
              className={`tab-btn ${tab === "companies" ? "active" : ""}`}
              onClick={() => setTab("companies")}
            >
              For Hiring Teams
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === "candidates" ? "active" : ""}`}
              onClick={() => setTab("candidates")}
            >
              For Candidates
            </button>
          </div>
        </div>

        {tab === "companies" ? (
          <div className="stat-grid">
            <div className="stat-box stack">
              <div className="round-title" style={{ margin: 0 }}>1. Post or Upload JD</div>
              <p className="muted small" style={{ margin: 0 }}>
                Upload a PDF/Word JD to prefill skills, CGPA cutoff, rounds, and generate a shareable join code.
              </p>
            </div>
            <div className="stat-box stack">
              <div className="round-title" style={{ margin: 0 }}>2. Automated AI Rounds</div>
              <p className="muted small" style={{ margin: 0 }}>
                Only eligible resumes enter the voice AI interview with adaptive follow-ups and browser proctoring.
              </p>
            </div>
            <div className="stat-box stack">
              <div className="round-title" style={{ margin: 0 }}>3. Ranked Scorecards</div>
              <p className="muted small" style={{ margin: 0 }}>
                Review answers vs ideal responses, skill cross-checks, risk score, email candidates, and export CSV/PDF.
              </p>
            </div>
          </div>
        ) : (
          <div className="stat-grid">
            <div className="stat-box stack">
              <div className="round-title" style={{ margin: 0 }}>1. Instant Resume Match</div>
              <p className="muted small" style={{ margin: 0 }}>
                Upload once or use your saved profile resume to see exact matched and missing skills before interviewing.
              </p>
            </div>
            <div className="stat-box stack">
              <div className="round-title" style={{ margin: 0 }}>2. Natural Voice Room</div>
              <p className="muted small" style={{ margin: 0 }}>
                Questions are tailored to your real projects with zero duplicates across attempts and hands-free auto-advance.
              </p>
            </div>
            <div className="stat-box stack">
              <div className="round-title" style={{ margin: 0 }}>3. Practice Studio</div>
              <p className="muted small" style={{ margin: 0 }}>
                Run solo practice interviews by choosing HR, Technical, or Behavioral rounds and inspect detailed feedback.
              </p>
            </div>
          </div>
        )}
      </section>

      <section id="open-roles" className="card glass-card fade-in">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Open roles</h2>
          <Link className="muted small" to="/login?mode=register">Sign up to apply →</Link>
        </div>

        {loading && (
          <div className="job-grid">
            <div className="skeleton-card" />
            <div className="skeleton-card" />
            <div className="skeleton-card" />
          </div>
        )}
        {!loading && jobs.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            No open roles right now. Recruiters can post one in under a minute.
          </p>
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
