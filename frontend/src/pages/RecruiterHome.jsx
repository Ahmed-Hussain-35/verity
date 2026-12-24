/*import { useEffect, useState } from "react";
import { api } from "../api";
import Topbar from "../components/Topbar";

const EXPERIENCE_LABEL = {
  fresher: "Fresher (0 yrs)",
  "1-3": "1-3 years",
  "3-5": "3-5 years",
  "5+": "5+ years",
};
const ROUND_LABEL = { hr: "HR round", technical: "Technical round", behavioral: "Behavioral round" };

const EMPTY = {
  title: "",
  company: "",
  location: "",
  jobType: "full-time",
  experience: "fresher",
  description: "",
  skills: "",
  minCgpa: "",
  atsCutoff: 50,
  rounds: ["hr", "technical", "behavioral"],
  mode: "dynamic",
};

export default function RecruiterHome() {
  const [jobs, setJobs] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);

  const load = () => api("/api/jobs/mine").then(setJobs).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const toggleRound = (r) =>
    setForm({
      ...form,
      rounds: form.rounds.includes(r) ? form.rounds.filter((x) => x !== r) : [...form.rounds, r],
    });

  async function create(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/api/jobs", { method: "POST", body: form });
      setForm(EMPTY);
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(job) {
    await api(`/api/jobs/${job._id}`, {
      method: "PATCH",
      body: { status: job.status === "open" ? "closed" : "open" },
    });
    load();
  }

  async function remove(job) {
    if (!window.confirm(`Delete "${job.title}"? This cannot be undone.`)) return;
    await api(`/api/jobs/${job._id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="page">
      <Topbar />

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>Your job postings</h2>
          <button className="btn" onClick={() => setShowForm(!showForm)}>
            {showForm ? "Cancel" : "Post a job"}
          </button>
        </div>
      </div>

      {showForm && (
        <form className="card stack" onSubmit={create}>
          <h3 style={{ margin: 0 }}>New job</h3>
          <div className="two-col">
            <input placeholder="Job title (e.g. Backend Developer)" value={form.title} onChange={set("title")} required />
            <input placeholder="Company" value={form.company} onChange={set("company")} required />
          </div>
          <div className="two-col">
            <input placeholder="Location (default Remote)" value={form.location} onChange={set("location")} />
            <select value={form.jobType} onChange={set("jobType")}>
              <option value="full-time">Full-time</option>
              <option value="internship">Internship</option>
              <option value="part-time">Part-time</option>
              <option value="contract">Contract</option>
            </select>
          </div>
          <textarea
            rows={7}
            placeholder="Job description: responsibilities, requirements, nice-to-haves. The AI uses this to check resumes and to shape the interview questions."
            value={form.description}
            onChange={set("description")}
            required
          />
          <input
            placeholder="Required skills, separated by commas (optional, AI also reads the description)"
            value={form.skills}
            onChange={set("skills")}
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
          <input
            type="range"
            min="0"
            max="100"
            value={form.atsCutoff}
            onChange={set("atsCutoff")}
          />
          <p className="muted small" style={{ margin: 0 }}>
            Candidates whose resume scores below this are told their resume does not match and cannot start the interview.
          </p>

          <div className="field-label">Interview rounds</div>
          <div className="round-grid">
            {Object.entries(ROUND_LABEL).map(([key, label]) => (
              <label key={key} className={`round-card ${form.rounds.includes(key) ? "on" : ""}`}>
                <span className="round-head">
                  <input type="checkbox" checked={form.rounds.includes(key)} onChange={() => toggleRound(key)} />
                  <span>{label}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="field-label">Number of questions</div>
          <div className="round-grid">
            <label className={`round-card ${form.mode === "fixed" ? "on" : ""}`}>
              <span className="round-head">
                <input type="radio" name="mode" checked={form.mode === "fixed"} onChange={() => setForm({ ...form, mode: "fixed" })} />
                <span>Fixed</span>
              </span>
              <p className="muted small">Every candidate gets the same number of questions.</p>
            </label>
            <label className={`round-card ${form.mode === "dynamic" ? "on" : ""}`}>
              <span className="round-head">
                <input type="radio" name="mode" checked={form.mode === "dynamic"} onChange={() => setForm({ ...form, mode: "dynamic" })} />
                <span>Dynamic</span>
              </span>
              <p className="muted small">The AI asks more or fewer questions depending on each candidate's answers.</p>
            </label>
          </div>

          {error && <div className="error">{error}</div>}
          <button className="btn" disabled={busy}>{busy ? "Posting..." : "Post job"}</button>
        </form>
      )}

      {jobs.length === 0 && !showForm && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>No jobs yet. Click "Post a job" to create your first one.</p>
        </div>
      )}

      {jobs.map((job) => (
        <div className="card" key={job._id}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <h3 style={{ margin: "0 0 4px" }}>{job.title}</h3>
              <div className="muted">
                {job.company} · {job.location} · {job.jobType}
              </div>
            </div>
            <span className={`chip ${job.status === "closed" ? "warn" : ""}`}>{job.status}</span>
          </div>
          <div className="chips">
            <span className="tag">{EXPERIENCE_LABEL[job.experience]}</span>
            <span className="tag">{job.interview.mode}</span>
            <span className="tag">{job.interview.rounds.map((r) => ROUND_LABEL[r]).join(" + ")}</span>
            <span className="tag">match cutoff {job.atsCutoff}%</span>
            {job.minCgpa != null && <span className="tag">min CGPA {job.minCgpa}</span>}
          </div>
          <div className="actions">
            <button className="btn ghost small-btn" onClick={() => toggleStatus(job)}>
              {job.status === "open" ? "Close job" : "Reopen job"}
            </button>
            <button className="btn danger small-btn" onClick={() => remove(job)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  );
}

*/

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useUI } from "../UIContext";
import Topbar from "../components/Topbar";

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
};

export default function RecruiterHome() {
  const { confirm, toast } = useUI();
  const [jobs, setJobs] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [parsing, setParsing] = useState(false);

  const load = () => api("/api/jobs/mine").then(setJobs).catch(() => {});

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

      const d = await api("/api/jobs/parse-jd", {
        method: "POST",
        body,
      });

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
    } catch (err) {
      setError(err.message);
    } finally {
      setParsing(false);
      e.target.value = "";
    }
  }

  async function create(e) {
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
      setShowForm(false);
      setShowMore(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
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
    });
    setShowMore(Boolean(job.salary || job.requirements || job.responsibilities || job.deadline || job.openings > 1));
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function duplicateJob(job) {
    startEdit(job);
    setEditingId(null);
    setForm((f) => ({ ...f, title: `${job.title} (Copy)` }));
    toast("Job loaded into form — adjust and post", "info");
  }

  function copyShareLink(job) {
    const url = `${window.location.origin}/jobs/${job._id}`;
    navigator.clipboard?.writeText(url).then(
      () => toast(`Share link copied (${job.joinCode || "link"})`, "ok"),
      () => toast(url, "info")
    );
  }

  async function toggleStatus(job) {
    setError("");
    try {
      const next = job.status === "open" ? "closed" : "open";
      await api(`/api/jobs/${job._id}`, {
        method: "PATCH",
        body: { status: next },
      });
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

  return (
    <div className="page">
      <Topbar />

      <div className="card">
        <div
          className="row"
          style={{ justifyContent: "space-between", alignItems: "center" }}
        >
          <h2 style={{ margin: 0 }}>Your job postings</h2>
          <button
            className="btn"
            onClick={() => {
              if (showForm) {
                setShowForm(false);
                setEditingId(null);
                setForm(EMPTY);
              } else {
                setEditingId(null);
                setForm(EMPTY);
                setShowForm(true);
              }
            }}
          >
            {showForm ? "Cancel" : "Post a job"}
          </button>
        </div>
      </div>

      {showForm && (
        <form className="card stack" onSubmit={create}>
          <h3 style={{ margin: 0 }}>{editingId ? "Edit job" : "New job"}</h3>

          <div className="upload-box">
            <div className="field-label">
              Have the job description as a file? Upload it and the form fills
              itself.
            </div>
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={importJD}
              disabled={parsing}
            />
            {parsing && (
              <p className="muted small" style={{ margin: 0 }}>
                Reading the file...
              </p>
            )}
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
            rows={7}
            placeholder="Job description: responsibilities, requirements, nice-to-haves. The AI uses this to check resumes and to shape the interview questions."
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
                <option key={v} value={v}>
                  {l}
                </option>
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

          <div className="field-label">
            Resume match cutoff: {form.atsCutoff}%
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={form.atsCutoff}
            onChange={set("atsCutoff")}
          />
          <p className="muted small" style={{ margin: 0 }}>
            Candidates whose resume scores below this are told their resume does
            not match and cannot start the interview.
          </p>

          <div className="field-label">Interview rounds</div>
          <div className="round-grid">
            {Object.entries(ROUND_LABEL).map(([key, label]) => (
              <label
                key={key}
                className={`round-card ${form.rounds.includes(key) ? "on" : ""}`}
              >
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
              <p className="muted small">
                Every candidate gets the same number of questions.
              </p>
            </label>

            <label
              className={`round-card ${form.mode === "dynamic" ? "on" : ""}`}
            >
              <span className="round-head">
                <input
                  type="radio"
                  name="mode"
                  checked={form.mode === "dynamic"}
                  onChange={() => setForm({ ...form, mode: "dynamic" })}
                />
                <span>Dynamic</span>
              </span>
              <p className="muted small">
                The AI asks more or fewer questions depending on each candidate's
                answers.
              </p>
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
                <input
                  placeholder="Salary / stipend (e.g. 8-12 LPA)"
                  value={form.salary}
                  onChange={set("salary")}
                />
                <input
                  type="number"
                  min="1"
                  max="500"
                  placeholder="Openings"
                  value={form.openings}
                  onChange={set("openings")}
                />
              </div>
              <input type="date" value={form.deadline} onChange={set("deadline")} />
              <textarea
                rows={3}
                placeholder="Responsibilities (optional)"
                value={form.responsibilities}
                onChange={set("responsibilities")}
              />
              <textarea
                rows={3}
                placeholder="Requirements / eligibility (optional)"
                value={form.requirements}
                onChange={set("requirements")}
              />
            </div>
          )}

          {error && <div className="error">{error}</div>}
          <button className="btn" disabled={busy}>
            {busy ? "Saving..." : editingId ? "Save changes" : "Post job"}
          </button>
        </form>
      )}

      {error && !showForm && <div className="error">{error}</div>}

      {jobs.length === 0 && !showForm && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No jobs yet. Click "Post a job" to create your first one.
          </p>
        </div>
      )}

      {jobs.map((job) => (
        <div className="card" key={job._id}>
          <div
            className="row"
            style={{ justifyContent: "space-between", alignItems: "flex-start" }}
          >
            <div>
              <h3 style={{ margin: "0 0 4px" }}>{job.title}</h3>
              <div className="muted">
                {job.company} · {job.location} · {job.jobType}
              </div>
            </div>
            <span className={`chip ${job.status === "closed" ? "warn" : ""}`}>
              {job.status}
            </span>
          </div>

          <div className="chips">
            <span className="tag">{EXPERIENCE_LABEL[job.experience]}</span>
            <span className="tag">{job.interview.mode}</span>
            <span className="tag">
              {job.interview.rounds.map((r) => ROUND_LABEL[r]).join(" + ")}
            </span>
            <span className="tag">match cutoff {job.atsCutoff}%</span>
            {job.minCgpa != null && (
              <span className="tag">min CGPA {job.minCgpa}</span>
            )}
            <span className="tag">
              {job.applicantCount ?? 0} {(job.applicantCount ?? 0) === 1 ? "applicant" : "applicants"}
            </span>
            {(job.interviewedCount ?? 0) > 0 && (
              <span className="tag">{job.interviewedCount} interviewed</span>
            )}
            {job.joinCode && <span className="tag">Code: {job.joinCode}</span>}
          </div>

          <div className="actions">
            <Link className="btn small-btn" to={`/jobs/${job._id}/applicants`}>
              View applicants
            </Link>
            <button className="btn ghost small-btn" onClick={() => startEdit(job)}>
              Edit
            </button>
            <button className="btn ghost small-btn" onClick={() => duplicateJob(job)}>
              Duplicate
            </button>
            <button className="btn ghost small-btn" onClick={() => copyShareLink(job)}>
              Copy link
            </button>
            <button
              className="btn ghost small-btn"
              onClick={() => toggleStatus(job)}
            >
              {job.status === "open" ? "Close job" : "Reopen job"}
            </button>
            <button className="btn danger small-btn" onClick={() => remove(job)}>
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}