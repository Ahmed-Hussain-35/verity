import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import { useScrollReveal } from "../utils/useScrollReveal";
import { usePageMeta } from "../utils/usePageMeta";

export default function OpenRoles() {
  const navigate = useNavigate();
  usePageMeta({
    title: "Available Jobs & Open Roles — Verity",
    description:
      "Browse open software, engineering, and internship roles hiring through Verity with instant ATS résumé matching and AI interviews.",
    path: "/roles",
  });
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [code, setCode] = useState("");

  useScrollReveal([loading]);

  useEffect(() => {
    api("/api/jobs/public")
      .then(setJobs)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function openCode(e) {
    e.preventDefault();
    const raw = code.trim();
    if (!raw) return;
    const match = raw.match(/\/jobs\/([^/?#]+)/i);
    const clean = (match ? decodeURIComponent(match[1]) : raw).trim();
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
            <h1 className="page-title" style={{ marginTop: 0 }}>
              Available <em>Jobs</em>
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
                <Link className="job-card-link" to={`/jobs/${job._id}`} key={job._id}>
                  <div className="job-card-head">
                    <div>
                      <h3 style={{ margin: 0 }}>{job.title}</h3>
                      <div className="muted small">
                        {job.company} {job.companyVerified ? "✓" : ""}
                      </div>
                    </div>
                    <span className="company-monogram">
                      {(job.company || "V").slice(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <p className="job-desc">{job.description}</p>
                  <div className="chips" style={{ margin: 0 }}>
                    <span className="tag">{job.jobType}</span>
                    <span className="tag">{job.experience}</span>
                    {job.salary && <span className="tag">{job.salary}</span>}
                    {(job.skills || []).slice(0, 2).map((s) => (
                      <span className="tag" key={s}>{s}</span>
                    ))}
                  </div>
                  <div className="job-card-foot">
                    <span>{job.location}</span>
                    <span>
                      {job.createdAt
                        ? `Posted ${new Date(job.createdAt).toLocaleDateString()}`
                        : "View role →"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
