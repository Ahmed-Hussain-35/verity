import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import Topbar from "../components/Topbar";
import SlidingTabs from "../components/SlidingTabs";

const EXPERIENCE_LABEL = {
  fresher: "Fresher (0 yrs)",
  "1-3": "1-3 years",
  "3-5": "3-5 years",
  "5+": "5+ years",
};

const ROUND_LABEL = {
  hr: "HR round",
  technical: "Technical round",
  behavioral: "Behavioral round",
};

const EMPTY = {
  title: "",
  company: "",
  location: "",
  jobType: "full-time",
  experience: "fresher",
  description: "",
  skills: "",
  minCgpa: "",
  salary: "",
  openings: 1,
  deadline: "",
  requirements: "",
  responsibilities: "",
  atsCutoff: 50,
  rounds: ["hr", "technical", "behavioral"],
  mode: "dynamic",
  showCandidateReport: false,
  sebRequired: false,
};

const FREE_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.uk",
  "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com",
  "me.com", "proton.me", "protonmail.com", "aol.com", "rediffmail.com",
]);

export default function RecruiterHome() {
  const { user } = useAuth();
  const { confirm, toast } = useUI();
  const recruiterDomain = String(user?.email || "").toLowerCase().split("@")[1] || "";
  const usingPersonalEmail = Boolean(recruiterDomain && FREE_DOMAINS.has(recruiterDomain));
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("list"); // list | form
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [teamJobId, setTeamJobId] = useState(null);
  const [teamEmail, setTeamEmail] = useState("");
  const [teamBusy, setTeamBusy] = useState(false);

  const load = () =>
    api("/api/jobs/mine")
      .then(setJobs)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const toggleRound = (r) =>
    setForm({
      ...form,
      rounds: form.rounds.includes(r)
        ? form.rounds.filter((x) => x !== r)
        : [...form.rounds, r],
    });

  async function importJD(e) {
    const file = e.target.files[0];
    if (!file) return;
    setError("");
    setParsing(true);
    try {
      const body = new FormData();
      body.append("jd", file);
      const d = await api("/api/jobs/parse-jd", { method: "POST", body });
      setForm((f) => ({
        ...f,
        title: d.title || f.title,
        company: d.company || f.company,
        location: d.location || f.location,
        jobType: d.jobType || f.jobType,
        experience: d.experience || f.experience,
        description: d.description || f.description,
        skills: d.skills?.length ? d.skills.join(", ") : f.skills,
        minCgpa: d.minCgpa === "" ? f.minCgpa : d.minCgpa,
      }));
      toast("Job description parsed", "ok");
    } catch (err) {
      setError(err.message);
    } finally {
      setParsing(false);
      e.target.value = "";
    }
  }

  async function saveJob(e) {
    e.preventDefault();
    setError("");
    const skillList = String(form.skills || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (skillList.length < 3) {
      setError("Add at least 3 required skills (separated by commas).");
      return;
    }
    setBusy(true);
    try {
      if (editingId) {
        await api(`/api/jobs/${editingId}`, { method: "PATCH", body: form });
        toast("Job updated", "ok");
      } else {
        await api("/api/jobs", { method: "POST", body: form });
        toast("Job posted", "ok");
      }
      setForm(EMPTY);
      setEditingId(null);
      setShowMore(false);
      setView("list");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function openNew() {
    setError("");
    setEditingId(null);
    setForm(EMPTY);
    setShowMore(false);
    setView("form");
  }

  function startEdit(job) {
    setError("");
    setEditingId(job._id);
    setForm({
      title: job.title || "",
      company: job.company || "",
      location: job.location || "",
      jobType: job.jobType || "full-time",
      experience: job.experience || "fresher",
      description: job.description || "",
      skills: (job.skills || []).join(", "),
      minCgpa: job.minCgpa ?? "",
      salary: job.salary || "",
      openings: job.openings ?? 1,
      deadline: job.deadline ? String(job.deadline).slice(0, 10) : "",
      requirements: job.requirements || "",
      responsibilities: job.responsibilities || "",
      atsCutoff: job.atsCutoff ?? 50,
      rounds: job.interview?.rounds || ["hr", "technical", "behavioral"],
      mode: job.interview?.mode || "dynamic",
      showCandidateReport: job.showCandidateReport === true,
      sebRequired: job.sebRequired === true,
    });
    setShowMore(Boolean(job.salary || job.requirements || job.responsibilities || job.deadline || job.openings > 1));
    setView("form");
  }

  function duplicateJob(job) {
    startEdit(job);
    setEditingId(null);
    setForm((f) => ({ ...f, title: `${job.title} (Copy)` }));
    toast("Job loaded into form — adjust and post", "info");
  }

  function copyShareLink(job) {
    const url = `${window.location.origin}/jobs/${job._id}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => toast(`Share link copied (${job.joinCode || "link"})`, "ok"),
        () => toast(url, "info")
      );
    } else {
      toast(url, "info");
    }
  }

  async function toggleStatus(job) {
    setError("");
    try {
      const next = job.status === "open" ? "closed" : "open";
      await api(`/api/jobs/${job._id}`, { method: "PATCH", body: { status: next } });
      toast(`Job ${next}`, "info");
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(job) {
    const ok = await confirm({
      title: `Delete "${job.title}"?`,
      message: "This permanently deletes the job and all submitted applications.",
      confirmText: "Delete job",
      danger: true,
    });
    if (!ok) return;
    setError("");
    try {
      await api(`/api/jobs/${job._id}`, { method: "DELETE" });
      toast("Job deleted", "info");
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const totalApplicants = jobs.reduce((s, j) => s + (j.applicantCount || 0), 0);
  const totalInterviewed = jobs.reduce((s, j) => s + (j.interviewedCount || 0), 0);
  const openCount = jobs.filter((j) => j.status === "open").length;

  const q = search.trim().toLowerCase();
  const visibleJobs = jobs.filter(
    (j) =>
      !q ||
      (j.title || "").toLowerCase().includes(q) ||
      (j.company || "").toLowerCase().includes(q) ||
      (j.joinCode || "").toLowerCase().includes(q)
  );

  return (
    <div className="page page-wide">
      <Topbar />

      <div className="card glass-card stack">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Recruiter Workspace</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Manage open roles, review ranked candidate scorecards, and share join codes.
            </p>
          </div>
          <SlidingTabs
            tabs={[
              { id: "list", label: `Job Postings (${jobs.length})` },
              { id: "form", label: editingId ? "Edit Job" : "+ Post a Job" },
            ]}
            active={view}
            onChange={(id) => (id === "form" && !editingId ? openNew() : setView(id))}
          />
        </div>

        <div className="stat-grid">
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Total postings</div>
            <div className="stat-val">{jobs.length}</div>
          </div>
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Open roles</div>
            <div className="stat-val">{openCount}</div>
          </div>
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Total applicants</div>
            <div className="stat-val">{totalApplicants}</div>
          </div>
          <div className="stat-box">
            <div className="muted small" style={{ margin: 0 }}>Interviews completed</div>
            <div className="stat-val">{totalInterviewed}</div>
          </div>
        </div>
      </div>

      {usingPersonalEmail && (
        <div className="stat-box row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="muted small" style={{ margin: 0 }}>
            You are signed in with a personal email (<strong>@{recruiterDomain}</strong>). Postings display a Personal Email label; use an official company email to display a <strong>Work Domain</strong> badge and post major enterprise brands.
          </span>
          <Link className="btn ghost small-btn" to="/profile">Company Profile</Link>
        </div>
      )}

      {view === "form" ? (
        <form className="card glass-card stack fade-in" onSubmit={saveJob}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0 }}>{editingId ? "Edit job" : "Create new job"}</h3>
            <button type="button" className="btn ghost small-btn" onClick={() => setView("list")}>
              ← Back to postings
            </button>
          </div>

          <div className="upload-box">
            <div className="field-label">
              Have the job description as a PDF or Word file? Upload it to auto-fill.
            </div>
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={importJD}
              disabled={parsing}
            />
            {parsing && <p className="muted small" style={{ margin: 0 }}>Reading the file...</p>}
          </div>

          <div className="two-col">
            <input
              placeholder="Job title (e.g. Backend Developer)"
              value={form.title}
              onChange={set("title")}
              required
            />
            <input
              placeholder="Company"
              value={form.company}
              onChange={set("company")}
              required
            />
          </div>

          <div className="two-col">
            <input
              placeholder="Location (default Remote)"
              value={form.location}
              onChange={set("location")}
            />
            <select value={form.jobType} onChange={set("jobType")}>
              <option value="full-time">Full-time</option>
              <option value="internship">Internship</option>
              <option value="part-time">Part-time</option>
              <option value="contract">Contract</option>
            </select>
          </div>

          <textarea
            rows={6}
            placeholder="Job description: responsibilities, requirements, nice-to-haves. The AI uses this to check resumes and shape questions."
            value={form.description}
            onChange={set("description")}
            required
          />

          <input
            placeholder="Required skills, separated by commas (at least 3, e.g. React, Node.js, MongoDB)"
            value={form.skills}
            onChange={set("skills")}
            required
          />

          <div className="two-col">
            <select value={form.experience} onChange={set("experience")}>
              {Object.entries(EXPERIENCE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
            <input
              type="number"
              step="0.1"
              min="0"
              max="10"
              placeholder="Minimum CGPA (optional)"
              value={form.minCgpa}
              onChange={set("minCgpa")}
            />
          </div>

          <div className="field-label">Resume match cutoff: {form.atsCutoff}%</div>
          <input type="range" min="0" max="100" value={form.atsCutoff} onChange={set("atsCutoff")} />

          <div className="field-label">Interview rounds</div>
          <div className="round-grid">
            {Object.entries(ROUND_LABEL).map(([key, label]) => (
              <label key={key} className={`round-card ${form.rounds.includes(key) ? "on" : ""}`}>
                <span className="round-head">
                  <input
                    type="checkbox"
                    checked={form.rounds.includes(key)}
                    onChange={() => toggleRound(key)}
                  />
                  <span>{label}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="field-label">Number of questions</div>
          <div className="round-grid">
            <label className={`round-card ${form.mode === "fixed" ? "on" : ""}`}>
              <span className="round-head">
                <input
                  type="radio"
                  name="mode"
                  checked={form.mode === "fixed"}
                  onChange={() => setForm({ ...form, mode: "fixed" })}
                />
                <span>Fixed</span>
              </span>
              <p className="muted small">Every candidate gets the same number of questions.</p>
            </label>
            <label className={`round-card ${form.mode === "dynamic" ? "on" : ""}`}>
              <span className="round-head">
                <input
                  type="radio"
                  name="mode"
                  checked={form.mode === "dynamic"}
                  onChange={() => setForm({ ...form, mode: "dynamic" })}
                />
                <span>Dynamic</span>
              </span>
              <p className="muted small">AI adapts question count to each candidate's answers.</p>
            </label>
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={form.showCandidateReport}
              onChange={(e) => setForm({ ...form, showCandidateReport: e.target.checked })}
            />
            <span className="muted small" style={{ margin: 0 }}>
              Share interview report with candidate (leave unchecked to keep actual interview scores recruiter-only).
            </span>
          </label>

          <label className="check-row">
            <input
              type="checkbox"
              checked={form.sebRequired}
              onChange={(e) => setForm({ ...form, sebRequired: e.target.checked })}
            />
            <span className="muted small" style={{ margin: 0 }}>
              Require Safe Exam Browser (free open-source kiosk app for Windows/macOS — blocks Alt+Tab, overlays &amp; background apps alongside Chrome screen-share lockdown).
            </span>
          </label>

          <button
            type="button"
            className="btn ghost small-btn"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setShowMore((v) => !v)}
          >
            {showMore ? "Hide extra job fields" : "+ More details (salary, openings, deadline, requirements)"}
          </button>

          {showMore && (
            <div className="stack">
              <div className="two-col">
                <input placeholder="Salary / stipend (e.g. 8-12 LPA)" value={form.salary} onChange={set("salary")} />
                <input type="number" min="1" max="500" placeholder="Openings" value={form.openings} onChange={set("openings")} />
              </div>
              <input type="date" value={form.deadline} onChange={set("deadline")} />
              <textarea rows={3} placeholder="Responsibilities (optional)" value={form.responsibilities} onChange={set("responsibilities")} />
              <textarea rows={3} placeholder="Requirements / eligibility (optional)" value={form.requirements} onChange={set("requirements")} />
            </div>
          )}

          {error && <div className="error">{error}</div>}
          <button className="btn" disabled={busy}>
            {busy ? "Saving..." : editingId ? "Save changes" : "Post job"}
          </button>
        </form>
      ) : (
        <div className="stack fade-in">
          {error && <div className="error">{error}</div>}

          <div className="card glass-card">
            <input
              placeholder="Filter postings by title, company, or join code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ marginBottom: 0 }}
            />
          </div>

          {loading ? (
            <div className="stack">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          ) : visibleJobs.length === 0 ? (
            <div className="card glass-card">
              <p className="muted" style={{ margin: 0 }}>
                {jobs.length === 0
                  ? 'No jobs yet. Click "+ Post a Job" to create your first one.'
                  : "No postings match your search."}
              </p>
            </div>
          ) : (
            visibleJobs.map((job) => (
              <div className="card glass-card" key={job._id}>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div className="row" style={{ alignItems: "center", gap: 8 }}>
                      <h3 style={{ margin: "0 0 4px" }}>{job.title}</h3>
                      {job.isOwner === false && <span className="chip accent">Shared with you</span>}
                    </div>
                    <div className="muted small" style={{ margin: 0 }}>
                      {job.company} · {job.location} · {job.jobType}
                    </div>
                  </div>
                  <span className={`chip ${job.status === "closed" ? "warn" : "ok"}`}>{job.status}</span>
                </div>

                <div className="chips">
                  <span className="tag">{EXPERIENCE_LABEL[job.experience] || job.experience}</span>
                  <span className="tag">{job.interview?.mode || "dynamic"}</span>
                  <span className="tag">
                    {(job.interview?.rounds || []).map((r) => ROUND_LABEL[r] || r).join(" + ")}
                  </span>
                  <span className="tag">cutoff {job.atsCutoff}%</span>
                  {job.sebRequired && <span className="chip accent">SEB Kiosk</span>}
                  {job.minCgpa != null && <span className="tag">min CGPA {job.minCgpa}</span>}
                  <span className="tag">
                    {job.applicantCount ?? 0} {(job.applicantCount ?? 0) === 1 ? "applicant" : "applicants"}
                  </span>
                  {(job.interviewedCount ?? 0) > 0 && (
                    <span className="tag">{job.interviewedCount} interviewed</span>
                  )}
                  {job.joinCode && <span className="tag mono">{job.joinCode}</span>}
                  {(job.collaborators || []).length > 0 && (
                    <span className="tag">{job.collaborators.length} teammate{job.collaborators.length > 1 ? "s" : ""}</span>
                  )}
                </div>

                <div className="actions">
                  <Link className="btn small-btn" to={`/jobs/${job._id}/applicants`}>
                    View applicants
                  </Link>
                  {job.isOwner !== false && (
                    <button className="btn ghost small-btn" onClick={() => startEdit(job)}>Edit</button>
                  )}
                  <button className="btn ghost small-btn" onClick={() => duplicateJob(job)}>Duplicate</button>
                  <button className="btn ghost small-btn" onClick={() => copyShareLink(job)}>Copy link</button>
                  {job.isOwner !== false && (
                    <button
                      type="button"
                      className="btn ghost small-btn"
                      onClick={() => {
                        setTeamEmail("");
                        setTeamJobId((prev) => (prev === job._id ? null : job._id));
                      }}
                    >
                      Team ({(job.collaborators || []).length})
                    </button>
                  )}
                  {job.isOwner !== false && (
                    <button className="btn ghost small-btn" onClick={() => toggleStatus(job)}>
                      {job.status === "open" ? "Close job" : "Reopen job"}
                    </button>
                  )}
                  {job.isOwner !== false && (
                    <button className="btn danger small-btn" onClick={() => remove(job)}>Delete</button>
                  )}
                </div>

                {teamJobId === job._id && job.isOwner !== false && (
                  <div className="stat-box stack" style={{ marginTop: 12, marginBottom: 0 }}>
                    <div className="small">
                      <strong>Hiring Team Access</strong> — Share this job with co-recruiters or engineering leads so they can review applicants, scorecards, and integrity reports without sharing your password.
                    </div>
                    {(job.collaborators || []).length > 0 && (
                      <div className="chips" style={{ margin: 0 }}>
                        {job.collaborators.map((c) => (
                          <span className="chip accent" key={c._id}>
                            {c.name || c.email} ({c.email}){" "}
                            <button
                              type="button"
                              style={{ border: "none", background: "none", cursor: "pointer", padding: "0 0 0 6px", color: "inherit", fontWeight: 700 }}
                              aria-label={`Remove ${c.email}`}
                              onClick={async () => {
                                setTeamBusy(true);
                                try {
                                  await api(`/api/jobs/${job._id}/collaborators/${c._id}`, { method: "DELETE" });
                                  toast("Teammate removed", "info");
                                  load();
                                } catch (err) {
                                  toast(err.message, "error");
                                } finally {
                                  setTeamBusy(false);
                                }
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <form
                      className="row"
                      style={{ gap: 8, alignItems: "center" }}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!teamEmail.trim()) return;
                        setTeamBusy(true);
                        try {
                          await api(`/api/jobs/${job._id}/collaborators`, {
                            method: "POST",
                            body: { email: teamEmail.trim() },
                          });
                          setTeamEmail("");
                          toast("Teammate added to job", "ok");
                          load();
                        } catch (err) {
                          toast(err.message, "error");
                        } finally {
                          setTeamBusy(false);
                        }
                      }}
                    >
                      <input
                        type="email"
                        placeholder="Teammate's recruiter email..."
                        value={teamEmail}
                        onChange={(e) => setTeamEmail(e.target.value)}
                        style={{ flex: 1, marginBottom: 0 }}
                        required
                      />
                      <button type="submit" className="btn small-btn" disabled={teamBusy}>
                        {teamBusy ? "Adding..." : "Invite teammate"}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
