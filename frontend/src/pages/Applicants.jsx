import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fetchBlob } from "../api";
import { useUI } from "../UIContext";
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
  const { confirm, toast } = useUI();
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [minScore, setMinScore] = useState("0");
  const [maxRisk, setMaxRisk] = useState("100");
  const [completedOnly, setCompletedOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const load = () =>
    api(`/api/applications/job/${jobId}`)
      .then(setData)
      .catch((e) => setError(e.message));

  useEffect(() => {
    setData(null);
    setSelectedIds([]);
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
  const minScoreNum = Number(minScore) || 0;
  const maxRiskNum = Number(maxRisk) || 100;
  const visible = applicants.filter((a) => {
    if (filter !== "all" && a.status !== filter) return false;
    if (minScoreNum > 0 && (a.interviewSummary?.avgScore ?? 0) < minScoreNum) return false;
    if (maxRiskNum < 100 && (a.interviewSummary?.proctoring?.riskScore ?? 0) > maxRiskNum) return false;
    if (completedOnly && (a.interviewSummary?.completionPct ?? 0) < 50) return false;
    if (!q) return true;
    return (
      (a.candidate?.name || "").toLowerCase().includes(q) ||
      (a.candidate?.email || "").toLowerCase().includes(q) ||
      (a.extracted?.skills || []).some((s) => s.toLowerCase().includes(q))
    );
  });

  const toggleSelect = (appId) =>
    setSelectedIds((prev) =>
      prev.includes(appId) ? prev.filter((x) => x !== appId) : [...prev, appId]
    );

  async function runBulkDecision(status) {
    if (!selectedIds.length) return;
    const label = status === "shortlisted" ? "pass to next round (Shortlist)" : "mark Not Selected (Reject)";
    const ok = await confirm({
      title: `${status === "shortlisted" ? "Bulk Shortlist" : "Bulk Reject"} ${selectedIds.length} applicant(s)?`,
      message: `This will ${label} and immediately notify ${selectedIds.length} selected candidate(s) in their Verity dashboard.`,
      confirmText: status === "shortlisted" ? "Confirm Shortlist" : "Confirm Reject",
      danger: status === "rejected",
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const r = await api(`/api/applications/job/${jobId}/bulk-decision`, {
        method: "POST",
        body: { applicationIds: selectedIds, status, notifyCandidate: true },
      });
      toast(`Updated ${r.updatedCount} applicant(s)${r.emailSentCount ? ` · ${r.emailSentCount} emails sent` : ""}`, "ok");
      setSelectedIds([]);
      load();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBulkBusy(false);
    }
  }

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
        <div className="two-col">
          <input
            placeholder="Search applicants by name, email, or skill"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ marginBottom: 0 }}
          />
          <div className="actions" style={{ alignItems: "center" }}>
            <select style={{ width: "auto", marginBottom: 0 }} value={minScore} onChange={(e) => setMinScore(e.target.value)} aria-label="Minimum interview score">
              <option value="0">Any score</option>
              <option value="3">Score ≥ 3.0 / 5</option>
              <option value="3.5">Score ≥ 3.5 / 5</option>
              <option value="4">Score ≥ 4.0 / 5</option>
            </select>
            <select style={{ width: "auto", marginBottom: 0 }} value={maxRisk} onChange={(e) => setMaxRisk(e.target.value)} aria-label="Max proctor risk">
              <option value="100">Any risk %</option>
              <option value="25">Low risk (≤ 25%)</option>
              <option value="50">Moderate risk (≤ 50%)</option>
            </select>
            <label className="check-row" style={{ marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={completedOnly}
                onChange={(e) => setCompletedOnly(e.target.checked)}
              />
              <span className="small muted" style={{ margin: 0 }}>≥ 50% answered</span>
            </label>
          </div>
        </div>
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
        {visible.length > 0 && (
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center", paddingTop: 6, borderTop: "1px solid var(--border)" }}>
            <div className="actions">
              <button
                type="button"
                className="btn ghost small-btn"
                onClick={() => setSelectedIds(visible.map((v) => v._id))}
              >
                Select all visible ({visible.length})
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  className="btn ghost small-btn"
                  onClick={() => setSelectedIds([])}
                >
                  Clear selection ({selectedIds.length})
                </button>
              )}
            </div>
            {selectedIds.length > 0 && (
              <div className="actions">
                <button type="button" className="btn small-btn" disabled={bulkBusy} onClick={() => runBulkDecision("shortlisted")}>
                  {bulkBusy ? "Updating..." : `Bulk Shortlist (${selectedIds.length})`}
                </button>
                <button type="button" className="btn danger small-btn" disabled={bulkBusy} onClick={() => runBulkDecision("rejected")}>
                  Bulk Reject ({selectedIds.length})
                </button>
              </div>
            )}
          </div>
        )}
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
                <input
                  type="checkbox"
                  checked={selectedIds.includes(a._id)}
                  onChange={() => toggleSelect(a._id)}
                  aria-label={`Select ${a.candidate?.name || "candidate"}`}
                  style={{ width: "auto", marginBottom: 0 }}
                />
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
