import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fetchBlob } from "../api";
import Topbar from "../components/Topbar";

const STATUS_META = {
  shortlisted: { label: "Shortlisted", cls: "ok" },
  interviewed: { label: "Interviewed", cls: "accent" },
  eligible: { label: "Eligible (pending interview)", cls: "" },
  resume_rejected: { label: "Resume did not match", cls: "warn" },
  rejected: { label: "Rejected", cls: "warn" },
};

const VERDICT_CLS = {
  "Strong hire": "ok",
  "Lean hire": "accent",
  "Not yet": "warn",
  Incomplete: "warn",
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "shortlisted", label: "Shortlisted" },
  { key: "interviewed", label: "Interviewed" },
  { key: "eligible", label: "Eligible" },
  { key: "rejected", label: "Rejected" },
  { key: "resume_rejected", label: "Resume rejected" },
];

export default function Applicants() {
  const { jobId } = useParams();
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () =>
      api(`/api/applications/job/${jobId}`)
        .then(setData)
        .catch((e) => setError(e.message));
    load();
    const timer = setInterval(load, 12000);
    return () => clearInterval(timer);
  }, [jobId]);

  async function downloadCsv() {
    setError("");
    setExporting(true);
    try {
      const blob = await fetchBlob(`/api/applications/job/${jobId}/export`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = (data?.job?.title || "applicants").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      a.href = url;
      a.download = `${slug}-applicants.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  }

  if (error && !data) {
    return (
      <div className="page">
        <Topbar />
        <div className="error">{error}</div>
        <Link className="btn ghost" to="/dashboard">Back to jobs</Link>
      </div>
    );
  }
  if (!data) return <p className="muted center">Loading applicants...</p>;

  const { job, counts, applicants } = data;
  const q = search.trim().toLowerCase();
  const visible = applicants.filter((a) => {
    if (filter !== "all" && a.status !== filter) return false;
    if (!q) return true;
    return (
      (a.candidate?.name || "").toLowerCase().includes(q) ||
      (a.candidate?.email || "").toLowerCase().includes(q) ||
      (a.extracted?.skills || []).some((s) => s.toLowerCase().includes(q))
    );
  });

  return (
    <div className="page">
      <Topbar />

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <Link className="muted small" to="/dashboard">← Back to job postings</Link>
            <h2 style={{ margin: "6px 0 4px" }}>{job.title}</h2>
            <div className="muted">
              {job.company} · {job.location} · cutoff {job.atsCutoff}%
              {job.minCgpa != null ? ` · min CGPA ${job.minCgpa}` : ""}
            </div>
          </div>
          <div className="actions">
            <button
              className="btn ghost small-btn"
              onClick={downloadCsv}
              disabled={exporting || applicants.length === 0}
            >
              {exporting ? "Exporting..." : "Export CSV"}
            </button>
          </div>
        </div>

        <div className="stat-grid" style={{ marginTop: 16 }}>
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Total applicants</div>
            <div className="stat-val">{counts.total}</div>
          </div>
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Interviewed</div>
            <div className="stat-val">{counts.interviewed}</div>
          </div>
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Shortlisted</div>
            <div className="stat-val">{counts.shortlisted}</div>
          </div>
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Eligible</div>
            <div className="stat-val">{counts.eligible}</div>
          </div>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="card stack">
        <input
          placeholder="Search applicants by name, email, or skill"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="filter-bar">
          {FILTERS.map((f) => {
            const count = f.key === "all" ? counts.total : counts[f.key] || 0;
            return (
              <button
                key={f.key}
                type="button"
                className={`pill-btn ${filter === f.key ? "active" : ""}`}
                onClick={() => setFilter(f.key)}
              >
                {f.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            {applicants.length === 0
              ? "No candidates have applied to this job yet."
              : "No applicants match this filter."}
          </p>
        </div>
      )}

      {visible.map((a) => {
        const rank = applicants.indexOf(a) + 1;
        const st = STATUS_META[a.status] || { label: a.status, cls: "" };
        const iv = a.interviewSummary;
        return (
          <div className="card" key={a._id}>
            <div className="applicant-card">
              <div className="row" style={{ alignItems: "center", gap: 12 }}>
                <div className="rank-badge">#{rank}</div>
                <div>
                  <h3 style={{ margin: "0 0 2px" }}>{a.candidate?.name || "Candidate"}</h3>
                  <div className="muted small" style={{ margin: 0 }}>
                    {a.candidate?.email}
                    {a.extracted?.cgpa != null ? ` · CGPA ${a.extracted.cgpa}` : ""}
                  </div>
                </div>
              </div>

              <div className="actions" style={{ alignItems: "center" }}>
                {iv?.status === "in_progress" && iv?.liveState?.active && (
                  <span className="chip ok radar-badge">
                    <span className="radar-ping-wrap" aria-hidden="true">
                      <span className="radar-ping-ring" />
                      <span className="radar-ping-core" />
                    </span>
                    LIVE · Q{iv.liveState.currentQuestionIndex || 1}/{iv.liveState.totalQuestions || iv.totalCount}
                  </span>
                )}
                <span className={`chip ${st.cls}`}>{st.label}</span>
                {iv?.verdict && (
                  <span className={`chip ${VERDICT_CLS[iv.verdict] || ""}`}>{iv.verdict}</span>
                )}
                <Link className="btn small-btn" to={`/applications/${a._id}`}>
                  Review
                </Link>
              </div>
            </div>

            <div className="chips" style={{ marginBottom: 0 }}>
              <span className="chip">
                Interview: {iv?.avgScore != null ? `${iv.avgScore.toFixed(1)} / 5` : "Not taken"}
              </span>
              <span className="chip">Resume match: {a.match?.score ?? 0}%</span>
              {iv && (
                <span className={`chip ${iv.completionPct != null && iv.completionPct < 50 ? "warn" : ""}`}>
                  Answered: {iv.answeredCount}/{iv.totalCount}
                  {iv.completionPct != null ? ` (${iv.completionPct}%)` : ""}
                </span>
              )}
              {a.recruiterNote && <span className="tag">Has note</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
