import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, fetchBlob } from "../api";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import Topbar from "../components/Topbar";

export default function Profile() {
  const { user, setUser, refreshUser, logout } = useAuth();
  const { confirm, promptModal, toast } = useUI();
  const navigate = useNavigate();

  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState("info"); // info | resume | security | privacy
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState({
    name: "",
    headline: "",
    location: "",
    phone: "",
    company: "",
    education: "",
    experienceYears: "",
    bio: "",
    skills: "",
    github: "",
    linkedin: "",
    portfolio: "",
  });
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumePreview, setResumePreview] = useState(null);

  useEffect(() => {
    refreshUser().catch(() => {});
    if (user?.role === "candidate") {
      api("/api/interviews").then(setHistory).catch(() => {});
    }
  }, [user?.role]);

  useEffect(() => {
    if (!user) return;
    const p = user.profile || {};
    setForm({
      name: user.name || "",
      headline: p.headline || "",
      location: p.location || "",
      phone: p.phone || "",
      company: p.company || "",
      education: p.education || "",
      experienceYears: p.experienceYears ?? "",
      bio: p.bio || "",
      skills: (p.skills || []).join(", "),
      github: p.links?.github || "",
      linkedin: p.links?.linkedin || "",
      portfolio: p.links?.portfolio || "",
    });
  }, [user]);

  useEffect(() => {
    return () => {
      if (resumePreview?.url) URL.revokeObjectURL(resumePreview.url);
    };
  }, [resumePreview]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function saveProfile(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api("/api/auth/me", {
        method: "PATCH",
        body: {
          name: form.name,
          profile: {
            headline: form.headline,
            location: form.location,
            phone: form.phone,
            company: form.company,
            education: form.education,
            experienceYears: form.experienceYears,
            bio: form.bio,
            skills: form.skills,
            links: {
              github: form.github,
              linkedin: form.linkedin,
              portfolio: form.portfolio,
            },
          },
        },
      });
      setUser(res.user);
      toast("Profile saved", "ok");
      setEditing(false);
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function uploadSavedResume(e) {
    const file = e.target.files[0];
    if (!file) return;
    setResumeBusy(true);
    try {
      const body = new FormData();
      body.append("resume", file);
      const res = await api("/api/auth/me/resume", { method: "POST", body });
      setUser(res.user);
      toast("Default resume saved", "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setResumeBusy(false);
      e.target.value = "";
    }
  }

  async function openSavedResume() {
    setResumeBusy(true);
    try {
      const blob = await fetchBlob("/api/auth/me/resume");
      const name = user?.profile?.savedResumeName || "resume.pdf";
      const isPdf = (blob.type || "").includes("pdf") || name.toLowerCase().endsWith(".pdf");
      if (isPdf) {
        const pdfBlob = blob.type === "application/pdf" ? blob : new Blob([blob], { type: "application/pdf" });
        const url = URL.createObjectURL(pdfBlob);
        if (resumePreview?.url) URL.revokeObjectURL(resumePreview.url);
        setResumePreview({ url, name });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast("Word (.docx) files download automatically; PDFs preview inline.", "info");
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setResumeBusy(false);
    }
  }

  async function removeSavedResume() {
    setResumeBusy(true);
    try {
      const res = await api("/api/auth/me/resume", { method: "DELETE" });
      setUser(res.user);
      toast("Saved resume removed", "info");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setResumeBusy(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setPwBusy(true);
    try {
      const res = await api("/api/auth/me/password", { method: "POST", body: pw });
      if (res?.token) localStorage.setItem("verity_token", res.token);
      setPw({ currentPassword: "", newPassword: "" });
      await refreshUser();
      toast("Password updated — other sessions signed out", "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setPwBusy(false);
    }
  }

  async function clearHistory() {
    const ok = await confirm({
      title: "Clear interview history?",
      message: "Remove all interviews from your history list? Companies keep their hiring records.",
      confirmText: "Clear history",
      danger: true,
    });
    if (!ok) return;
    try {
      await api("/api/interviews", { method: "DELETE" });
      setHistory((prev) => prev.filter((iv) => !iv.isPractice && iv.status !== "completed"));
      toast("Completed & practice history cleared", "ok");
    } catch (err) {
      toast(err.message, "error");
    }
  }

  async function deleteAccount() {
    const typed = await promptModal({
      title: "Delete account permanently",
      message: "This deletes your account, jobs/applications, saved resumes, and interview history.\n\nType DELETE to confirm.",
      placeholder: "Type DELETE",
      matchText: "DELETE",
      confirmText: "Delete account",
      danger: true,
    });
    if (typed !== "DELETE") return;
    try {
      await api("/api/auth/me", { method: "DELETE" });
      toast("Account deleted", "info");
      logout();
      navigate("/");
    } catch (err) {
      toast(err.message, "error");
    }
  }

  const savedName = user?.profile?.savedResumeName;
  const p = user?.profile || {};
  const initials = (user?.name || "V")
    .split(/\s+/)
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="page page-wide">
      <Topbar />

      <div className="card glass-card profile-hero-card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 18 }}>
          <div className="row" style={{ alignItems: "center", gap: 18 }}>
            <div className="profile-avatar-lg">{initials}</div>
            <div className="stack" style={{ gap: 4 }}>
              <div className="row" style={{ alignItems: "center", gap: 10 }}>
                <h2 style={{ margin: 0 }}>{user?.name}</h2>
                <span className="chip accent">{user?.role}</span>
              </div>
              {p.headline && <div style={{ color: "var(--text)", fontSize: "0.96rem" }}>{p.headline}</div>}
              <div className="muted small" style={{ margin: 0 }}>
                {user?.email}
                {p.location ? ` · ${p.location}` : ""}
                {p.company && user?.role === "recruiter" ? ` · ${p.company}` : ""}
                {p.education && user?.role === "candidate" ? ` · ${p.education}` : ""}
              </div>
            </div>
          </div>

          <div className="actions">
            {editing ? (
              <button type="button" className="btn ghost small-btn" onClick={() => setEditing(false)}>
                ← Back to profile
              </button>
            ) : (
              <button type="button" className="btn small-btn" onClick={() => { setTab("info"); setEditing(true); }}>
                Edit profile
              </button>
            )}
          </div>
        </div>

        {editing && (
          <div className="tab-strip" style={{ marginTop: 18, marginBottom: 0 }}>
            <button type="button" className={`tab-btn ${tab === "info" ? "active" : ""}`} onClick={() => setTab("info")}>
              Profile Info
            </button>
            {user?.role === "candidate" && (
              <button type="button" className={`tab-btn ${tab === "resume" ? "active" : ""}`} onClick={() => setTab("resume")}>
                Saved Résumé
              </button>
            )}
            <button type="button" className={`tab-btn ${tab === "security" ? "active" : ""}`} onClick={() => setTab("security")}>
              Security
            </button>
            <button type="button" className={`tab-btn ${tab === "privacy" ? "active" : ""}`} onClick={() => setTab("privacy")}>
              Account &amp; Privacy
            </button>
          </div>
        )}
      </div>

      {!editing && (
        <div className="stack fade-in" style={{ gap: 18 }}>
          {p.bio && (
            <div className="card glass-card">
              <div className="round-title" style={{ marginTop: 0 }}>About</div>
              <p style={{ margin: 0 }}>{p.bio}</p>
            </div>
          )}

          {user?.role === "candidate" && (
            <>
              <div className="card glass-card">
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div className="round-title" style={{ margin: 0 }}>Skills &amp; Interests</div>
                  <button type="button" className="btn ghost small-btn" onClick={() => { setTab("info"); setEditing(true); }}>
                    Update skills
                  </button>
                </div>
                {(p.skills || []).length > 0 ? (
                  <div className="chips" style={{ margin: 0 }}>
                    {p.skills.map((s) => <span className="chip" key={s}>{s}</span>)}
                  </div>
                ) : (
                  <p className="muted small" style={{ margin: 0 }}>No skills added yet.</p>
                )}
              </div>

              <div className="card glass-card">
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div className="round-title" style={{ marginTop: 0 }}>Saved Résumé</div>
                    <div style={{ fontWeight: 500 }}>{savedName || "No default résumé uploaded yet"}</div>
                  </div>
                  <div className="actions">
                    {savedName && (
                      <button type="button" className="btn ghost small-btn" disabled={resumeBusy} onClick={openSavedResume}>
                        Preview / Download
                      </button>
                    )}
                    <button type="button" className="btn ghost small-btn" onClick={() => { setTab("resume"); setEditing(true); }}>
                      {savedName ? "Replace" : "Upload résumé"}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="card glass-card">
            <div className="round-title" style={{ marginTop: 0 }}>Social Links</div>
            <div className="social-grid two-by-two">
              <div className="stat-box">
                <div className="muted small">Email</div>
                <span className="small">{user?.email}</span>
              </div>
              <div className="stat-box">
                <div className="muted small">LinkedIn</div>
                {p.links?.linkedin ? (
                  <a href={p.links.linkedin} target="_blank" rel="noreferrer">View profile →</a>
                ) : (
                  <span className="muted small">Not connected</span>
                )}
              </div>
              {user?.role === "candidate" && (
                <div className="stat-box">
                  <div className="muted small">GitHub</div>
                  {p.links?.github ? (
                    <a href={p.links.github} target="_blank" rel="noreferrer">View profile →</a>
                  ) : (
                    <span className="muted small">Not connected</span>
                  )}
                </div>
              )}
              <div className="stat-box">
                <div className="muted small">{user?.role === "recruiter" ? "Company website" : "Portfolio"}</div>
                {p.links?.portfolio ? (
                  <a href={p.links.portfolio} target="_blank" rel="noreferrer">Visit link →</a>
                ) : (
                  <span className="muted small">Not connected</span>
                )}
              </div>
            </div>
          </div>

          {user?.role === "candidate" && (
            <div className="card glass-card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div>
                  <div className="round-title" style={{ margin: 0 }}>Interview History</div>
                  <div className="muted small">{history.length} interviews completed</div>
                </div>
                <Link className="btn small-btn" to="/dashboard">Practice New Interview</Link>
              </div>
              {history.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>No interviews recorded yet.</p>
              ) : (
                history.slice(0, 8).map((iv) => (
                  <div className="history-row" key={iv._id}>
                    <Link
                      to={
                        iv.status === "completed"
                          ? `/interview/${iv._id}/report`
                          : !iv.isPractice || iv.isTestMode
                          ? `/lobby/interview/${iv._id}${iv.isTestMode ? "?test=1" : ""}`
                          : `/interview/${iv._id}`
                      }
                      className="row"
                      style={{ justifyContent: "space-between", alignItems: "center", width: "100%" }}
                    >
                      <div>
                        <strong>{iv.role}</strong>{" "}
                        {iv.isPractice && <span className="tag">Practice</span>}
                        <div className="muted small">
                          {new Date(iv.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <span className={`chip ${iv.status === "completed" ? (iv.canViewReport ? "ok" : "accent") : ""}`}>
                        {iv.status === "completed"
                          ? iv.canViewReport
                            ? "View Feedback →"
                            : "Submitted"
                          : "In progress →"}
                      </span>
                    </Link>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="row" style={{ justifyContent: "flex-end", gap: 10 }}>
            <button type="button" className="btn ghost small-btn" onClick={() => { setTab("security"); setEditing(true); }}>
              Password &amp; Security
            </button>
            <button type="button" className="btn ghost danger small-btn" onClick={() => { setTab("privacy"); setEditing(true); }}>
              Account &amp; Privacy
            </button>
          </div>
        </div>
      )}

      {editing && tab === "info" && (
        <form className="card glass-card stack fade-in" onSubmit={saveProfile}>
          <div className="round-title" style={{ marginTop: 0 }}>Profile details</div>
          <div className="two-col">
            <input placeholder="Full name" value={form.name} onChange={set("name")} required />
            <input
              placeholder={user?.role === "recruiter" ? "Headline (e.g. Tech Recruiter)" : "Headline (e.g. Final-year CSE Student)"}
              value={form.headline}
              onChange={set("headline")}
            />
          </div>
          <div className="two-col">
            <input placeholder="Location (e.g. Hyderabad, India)" value={form.location} onChange={set("location")} />
            <input placeholder="Phone number" value={form.phone} onChange={set("phone")} />
          </div>

          {user?.role === "recruiter" ? (
            <input placeholder="Company name" value={form.company} onChange={set("company")} />
          ) : (
            <>
              <div className="two-col">
                <input placeholder="Education (e.g. B.E. CSE, Osmania University)" value={form.education} onChange={set("education")} />
                <input
                  type="number"
                  min="0"
                  max="50"
                  placeholder="Years of experience"
                  value={form.experienceYears}
                  onChange={set("experienceYears")}
                />
              </div>
              <input
                placeholder="Skills (comma-separated, e.g. React, Node.js, MongoDB)"
                value={form.skills}
                onChange={set("skills")}
              />
            </>
          )}

          <textarea rows={3} placeholder="Short bio..." value={form.bio} onChange={set("bio")} />

          <div className="two-col">
            <input placeholder="LinkedIn URL" value={form.linkedin} onChange={set("linkedin")} />
            <input
              placeholder={user?.role === "recruiter" ? "Company website URL" : "GitHub URL"}
              value={user?.role === "recruiter" ? form.portfolio : form.github}
              onChange={set(user?.role === "recruiter" ? "portfolio" : "github")}
            />
          </div>
          {user?.role === "candidate" && (
            <input placeholder="Portfolio / website URL" value={form.portfolio} onChange={set("portfolio")} />
          )}

          <div>
            <button className="btn" disabled={busy}>
              {busy ? "Saving..." : "Save profile"}
            </button>
          </div>
        </form>
      )}

      {editing && tab === "resume" && user?.role === "candidate" && (
        <div className="card glass-card stack fade-in">
          <div className="round-title" style={{ marginTop: 0 }}>Saved default resume</div>
          <p className="muted small" style={{ margin: 0 }}>
            Save your resume once here to apply to open jobs in one click.
          </p>
          {savedName ? (
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span><strong>{savedName}</strong></span>
              <div className="actions">
                <button type="button" className="btn ghost small-btn" disabled={resumeBusy} onClick={openSavedResume}>
                  Preview
                </button>
                <button type="button" className="btn danger small-btn" disabled={resumeBusy} onClick={removeSavedResume}>
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>No saved resume yet.</p>
          )}
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            disabled={resumeBusy}
            onChange={uploadSavedResume}
          />
        </div>
      )}

      {editing && tab === "security" && (
        <form className="card glass-card stack fade-in" onSubmit={changePassword}>
          <div className="round-title" style={{ marginTop: 0 }}>
            {user?.hasPassword ? "Change password" : "Set an email password"}
          </div>
          {user?.hasPassword && (
            <input
              type="password"
              placeholder="Current password"
              value={pw.currentPassword}
              onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })}
              required
            />
          )}
          <input
            type="password"
            placeholder="New password (min 6 characters)"
            value={pw.newPassword}
            onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
            required
          />
          <div>
            <button className="btn" disabled={pwBusy}>
              {pwBusy ? "Updating..." : "Update password"}
            </button>
          </div>
        </form>
      )}

      {editing && tab === "privacy" && (
        <div className="card glass-card danger-zone stack fade-in">
          <div className="round-title" style={{ marginTop: 0, color: "var(--danger)" }}>
            Account &amp; privacy controls
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Calibrate eye proctoring, clear your candidate history, or permanently delete your account and all uploaded data.
          </p>
          <div className="actions">
            <Link className="btn ghost small-btn" to="/proctor-lab">
              Proctor Calibration Lab
            </Link>
            {user?.role === "candidate" && (
              <button type="button" className="btn ghost small-btn" onClick={clearHistory}>
                Clear interview history
              </button>
            )}
            <button type="button" className="btn danger small-btn" onClick={deleteAccount}>
              Delete account
            </button>
          </div>
        </div>
      )}

      {resumePreview && (
        <div
          className="modal-back"
          onClick={() => {
            URL.revokeObjectURL(resumePreview.url);
            setResumePreview(null);
          }}
        >
          <div className="modal modal-wide stack" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{resumePreview.name}</h3>
              <div className="actions">
                <a className="btn ghost small-btn" href={resumePreview.url} target="_blank" rel="noreferrer">
                  Open in new tab
                </a>
                <a className="btn ghost small-btn" href={resumePreview.url} download={resumePreview.name}>
                  Download
                </a>
                <button
                  type="button"
                  className="btn small-btn"
                  onClick={() => {
                    URL.revokeObjectURL(resumePreview.url);
                    setResumePreview(null);
                  }}
                >
                  Close
                </button>
              </div>
            </div>
            <iframe className="pdf-frame" src={resumePreview.url} title={resumePreview.name} />
          </div>
        </div>
      )}
    </div>
  );
}
