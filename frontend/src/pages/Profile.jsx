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

  const [tab, setTab] = useState("info"); // info | resume | security | privacy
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
  }, []);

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
      const url = URL.createObjectURL(blob);
      const name = user?.profile?.savedResumeName || "resume.pdf";
      if (name.toLowerCase().endsWith(".pdf")) {
        if (resumePreview?.url) URL.revokeObjectURL(resumePreview.url);
        setResumePreview({ url, name });
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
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
      await api("/api/auth/me/password", { method: "POST", body: pw });
      setPw({ currentPassword: "", newPassword: "" });
      await refreshUser();
      toast("Password updated", "ok");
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
      toast("Interview history cleared", "ok");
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

  return (
    <div className="page page-wide">
      <Topbar />

      <div className="card glass-card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>{user?.name}</h2>
            <div className="muted small" style={{ margin: 0 }}>
              {user?.email} · {user?.role}
              {user?.hasGoogle ? " · Google linked" : ""}
            </div>
          </div>
          <div className="tab-strip">
            <button type="button" className={`tab-btn ${tab === "info" ? "active" : ""}`} onClick={() => setTab("info")}>
              Profile Info
            </button>
            {user?.role === "candidate" && (
              <button type="button" className={`tab-btn ${tab === "resume" ? "active" : ""}`} onClick={() => setTab("resume")}>
                Saved Resume
              </button>
            )}
            <button type="button" className={`tab-btn ${tab === "security" ? "active" : ""}`} onClick={() => setTab("security")}>
              Security
            </button>
            <button type="button" className={`tab-btn ${tab === "privacy" ? "active" : ""}`} onClick={() => setTab("privacy")}>
              Account &amp; Privacy
            </button>
          </div>
        </div>
      </div>

      {tab === "info" && (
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

      {tab === "resume" && user?.role === "candidate" && (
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

      {tab === "security" && (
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

      {tab === "privacy" && (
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
            <iframe className="pdf-frame" src={resumePreview.url} title={resumePreview.name} />
          </div>
        </div>
      )}
    </div>
  );
}
