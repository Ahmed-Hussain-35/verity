import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";

export default function OpenRoles() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [code, setCode] = useState("");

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

  const q = search.trim().toLowerCase();
  const visible = jobs.filter((j) => {
    if (typeFilter !== "all" && j.jobType !== typeFilter) return false;
    if (!q) return true;
    return (
      j.title.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      (j.skills || []).some((s) => s.toLowerCase().includes(q))
    );
  });

  return (
    <div className="landing-shell">
      <PublicNav />

      <main className="page-section">
        <div className="landing-inner">
          <div className="page-hero fade-in">
            <span className="kicker">Careers &amp; Invites</span>
            <h1 className="page-title">
              Open <em>roles.</em>
            </h1>
            <p className="hero-lead">
              Explore live positions hiring through Verity or enter a company invite code directly.
            </p>

            <div className="roles-toolbar">
              <input
                placeholder="Search title, company, or skill..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Filter open roles"
              />
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Job type"
              >
                <option value="all">All types</option>
                <option value="full-time">Full-time</option>
                <option value="internship">Internship</option>
                <option value="part-time">Part-time</option>
                <option value="contract">Contract</option>
              </select>
              <form className="code-bar" onSubmit={openCode}>
                <input
                  placeholder="Join code (e.g. VRT-A1B2)"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  aria-label="Job join code"
                />
                <button className="btn ghost small-btn" type="submit">Open →</button>
              </form>
            </div>
          </div>

          <div style={{ marginTop: 32 }}>
            {loading && (
              <div className="job-grid">
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            )}

            {!loading && visible.length === 0 && (
              <div className="card">
                <p className="muted" style={{ margin: 0 }}>
                  No matching roles found right now. Sign in to run a custom practice interview or post a role.
                </p>
              </div>
            )}

            <div className="job-grid">
              {visible.map((job) => (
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
                  <div style={{ marginTop: "auto", paddingTop: 6 }}>
                    <Link className="btn ghost small-btn" to={`/jobs/${job._id}`}>View role →</Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
