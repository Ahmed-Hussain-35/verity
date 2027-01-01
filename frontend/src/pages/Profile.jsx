import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, fetchBlob } from "../api";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import Topbar from "../components/Topbar";

const safeHref = (u) => (typeof u === "string" && /^https?:\/\//i.test(u.trim()) ? u.trim() : "");

const SOCIAL_ACCOUNTS = [
  {
    key: "linkedin",
    label: "LinkedIn",
    placeholder: "Username or full URL (e.g. ahmed-hussain)",
    roles: ["candidate", "recruiter"],
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
      </svg>
    ),
  },
  {
    key: "github",
    label: "GitHub",
    placeholder: "GitHub username or URL (e.g. Ahmed-Hussain-35)",
    roles: ["candidate"],
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5c.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34c-.46-1.16-1.11-1.47-1.11-1.47c-.91-.62.07-.6.07-.6c1 .07 1.53 1.03 1.53 1.03c.87 1.52 2.34 1.07 2.91.83c.09-.65.35-1.09.63-1.34c-2.22-.25-4.55-1.11-4.55-4.92c0-1.11.38-2 1.03-2.71c-.1-.25-.45-1.29.1-2.64c0 0 .84-.27 2.75 1.02c.79-.22 1.65-.33 2.5-.33c.85 0 1.71.11 2.5.33c1.91-1.29 2.75-1.02 2.75-1.02c.55 1.35.2 2.39.1 2.64c.65.71 1.03 1.6 1.03 2.71c0 3.82-2.34 4.66-4.57 4.91c.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
      </svg>
    ),
  },
  {
    key: "leetcode",
    label: "LeetCode",
    placeholder: "LeetCode username or URL",
    roles: ["candidate"],
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
      </svg>
    ),
  },
  {
    key: "x",
    label: "X (Twitter)",
    placeholder: "@handle or https://x.com/handle",
    roles: ["candidate", "recruiter"],
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    key: "portfolio",
    label: "Portfolio / Website",
    labelRecruiter: "Company website",
    placeholder: "https://yourdomain.com",
    roles: ["candidate", "recruiter"],
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
    ),
  },
];

export default function Profile() {
  const { user, setUser, refreshUser, logout } = useAuth();
  const { confirm, promptModal, toast } = useUI();
  const [searchParams, setSearchParams] = useSearchParams();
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
    leetcode: "",
    x: "",
    portfolio: "",
  });
  const [connectingKey, setConnectingKey] = useState("");
  const [connectVal, setConnectVal] = useState("");
  const [connectBusy, setConnectBusy] = useState(false);
  const [oauthProviders, setOauthProviders] = useState({ github: false, linkedin: false });

  useEffect(() => {
    const oauthErr = searchParams.get("oauth_error");
    if (oauthErr) {
      toast(oauthErr, "error");
      const next = new URLSearchParams(searchParams);
      next.delete("oauth_error");
      setSearchParams(next, { replace: true });
    }
    api("/api/auth/oauth/providers")
      .then((d) => setOauthProviders((prev) => ({ ...prev, ...d })))
      .catch(() => {});
  }, []);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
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
      leetcode: p.links?.leetcode || "",
      x: p.links?.x || "",
      portfolio: p.links?.portfolio || "",
    });
  }, [user]);

  useEffect(() => {
    if (!resumePreview) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        URL.revokeObjectURL(resumePreview.url);
        setResumePreview(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resumePreview]);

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
              leetcode: form.leetcode,
              x: form.x,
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

  async function saveSocialLink(key, rawValue) {
    setConnectBusy(true);
    try {
      let res;
      if (!rawValue && (key === "github" || key === "linkedin") && pVerified(key)) {
        res = await api(`/api/auth/oauth/${key}`, { method: "DELETE" });
      } else {
        res = await api("/api/auth/me", {
          method: "PATCH",
          body: { profile: { links: { [key]: rawValue } } },
        });
      }
      setUser(res.user);
      setConnectingKey("");
      setConnectVal("");
      toast(rawValue ? "Profile link saved" : "Profile disconnected", "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setConnectBusy(false);
    }
  }

  const pVerified = (key) => Boolean(user?.profile?.verifiedLinks?.[key]);

  async function startOAuthConnect(provider) {
    setConnectBusy(true);
    try {
      const res = await api(`/api/auth/oauth/${provider}/connect`, { method: "POST" });
      if (res?.url) window.location.href = res.url;
    } catch (err) {
      toast(err.message, "error");
      setConnectBusy(false);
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

  async function sendVerificationCode() {
    setOtpBusy(true);
    try {
      const r = await api("/api/auth/resend-verification", { method: "POST" });
      toast(r.message || "Verification code sent", "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setOtpBusy(false);
    }
  }

  async function verifyEmailCode(e) {
    e.preventDefault();
    setOtpBusy(true);
    try {
      const r = await api("/api/auth/verify-email", { method: "POST", body: { code: otpCode } });
      if (r?.user) setUser(r.user);
      setOtpCode("");
      toast("Email verified", "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setOtpBusy(false);
    }
  }

  async function exportMyData() {
    try {
      const data = await api("/api/auth/me/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "verity-personal-data-export.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast("Personal data exported", "ok");
    } catch (err) {
      toast(err.message, "error");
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

          <div className="card glass-card stack" style={{ gap: 14 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div className="round-title" style={{ margin: 0 }}>Connected Accounts &amp; Links</div>
                <p className="muted small" style={{ margin: "2px 0 0" }}>
                  {user?.role === "recruiter"
                    ? "Link your LinkedIn, X, and company website so candidates recognize your team."
                    : "Connect LinkedIn, GitHub, LeetCode, and your portfolio so recruiters can review your work in 1 click."}
                </p>
              </div>
              <span className="muted small" style={{ fontVariantNumeric: "tabular-nums" }}>{user?.email}</span>
            </div>

            <div className="cw-list-box">
              {SOCIAL_ACCOUNTS.filter((acc) => acc.roles.includes(user?.role || "candidate")).map((acc) => {
                const rawUrl = p.links?.[acc.key] || "";
                const href = safeHref(rawUrl);
                const isOAuthProvider = acc.key === "github" || acc.key === "linkedin";
                const isVerified = isOAuthProvider && Boolean(p.verifiedLinks?.[acc.key]);
                const verifiedName = isOAuthProvider ? p.verifiedNames?.[acc.key] || "" : "";
                const oauthReady = isOAuthProvider && Boolean(oauthProviders[acc.key]);
                const label = user?.role === "recruiter" && acc.labelRecruiter ? acc.labelRecruiter : acc.label;
                const isEditingThis = connectingKey === acc.key;
                const displayHandle = href
                  ? href.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")
                  : verifiedName || "";
                return (
                  <div className="cw-list-row" key={acc.key} style={{ gap: 12 }}>
                    <div className="row" style={{ alignItems: "center", gap: 12, flex: 1, minWidth: 210 }}>
                      <div className="social-icon-box" aria-hidden="true">{acc.icon}</div>
                      <div style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: 8, alignItems: "center" }}>
                          <span style={{ fontWeight: 600, fontSize: "0.92rem" }}>{label}</span>
                          {isVerified && (
                            <span className="chip ok" style={{ padding: "1px 7px", fontSize: "0.7rem" }}>
                              Verified
                            </span>
                          )}
                        </div>
                        <div className="muted small" style={{ margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>
                          {displayHandle || "Not connected"}
                        </div>
                      </div>
                    </div>

                    {isEditingThis ? (
                      <form
                        className="row"
                        style={{ gap: 8, flex: 1, minWidth: 260, justifyContent: "flex-end" }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveSocialLink(acc.key, connectVal);
                        }}
                      >
                        <input
                          style={{ margin: 0, flex: 1, minWidth: 180 }}
                          placeholder={acc.placeholder}
                          value={connectVal}
                          onChange={(e) => setConnectVal(e.target.value)}
                          autoFocus
                        />
                        <button type="submit" className="btn small-btn" disabled={connectBusy}>
                          {connectBusy ? "Saving..." : "Save"}
                        </button>
                        <button
                          type="button"
                          className="btn ghost small-btn"
                          onClick={() => {
                            setConnectingKey("");
                            setConnectVal("");
                          }}
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="actions" style={{ margin: 0 }}>
                        {isOAuthProvider && oauthReady && !isVerified && (
                          <button
                            type="button"
                            className="btn small-btn"
                            disabled={connectBusy}
                            onClick={() => startOAuthConnect(acc.key)}
                            title={`Authenticate with ${label}`}
                          >
                            {href ? `Verify ${label}` : `Login with ${label}`}
                          </button>
                        )}
                        {href ? (
                          <>
                            <a className="btn ghost small-btn" href={href} target="_blank" rel="noreferrer">
                              Open profile
                            </a>
                            <button
                              type="button"
                              className="btn ghost small-btn"
                              onClick={() => {
                                setConnectingKey(acc.key);
                                setConnectVal(rawUrl);
                              }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn danger small-btn"
                              disabled={connectBusy}
                              onClick={() => saveSocialLink(acc.key, "")}
                            >
                              Disconnect
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className={`btn ${isOAuthProvider && oauthReady ? "ghost" : ""} small-btn`}
                              onClick={() => {
                                setConnectingKey(acc.key);
                                setConnectVal("");
                              }}
                            >
                              {isOAuthProvider && oauthReady ? "Add URL" : `Connect ${label}`}
                            </button>
                            {isVerified && (
                              <button
                                type="button"
                                className="btn danger small-btn"
                                disabled={connectBusy}
                                onClick={() => saveSocialLink(acc.key, "")}
                              >
                                Disconnect
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {user?.role === "candidate" && (
            <div className="card glass-card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div>
                  <div className="round-title" style={{ margin: 0 }}>Interview History</div>
                  <div className="muted small">
                    {history.filter((i) => i.status === "completed").length} interviews completed
                  </div>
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
                          ? `/interview/${iv._id}/report${iv.isTestMode ? "?test=1" : ""}`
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
            <input placeholder="LinkedIn username or URL" value={form.linkedin} onChange={set("linkedin")} />
            <input
              placeholder={user?.role === "recruiter" ? "Company website URL" : "GitHub username or URL"}
              value={user?.role === "recruiter" ? form.portfolio : form.github}
              onChange={set(user?.role === "recruiter" ? "portfolio" : "github")}
            />
          </div>
          {user?.role === "candidate" ? (
            <div className="two-col">
              <input placeholder="LeetCode username or URL" value={form.leetcode} onChange={set("leetcode")} />
              <input placeholder="Portfolio / website URL" value={form.portfolio} onChange={set("portfolio")} />
            </div>
          ) : null}
          <input placeholder="X (Twitter) handle or URL" value={form.x} onChange={set("x")} />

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
        <div className="stack fade-in">
          {user?.canVerifyEmail && !user?.emailVerified && (
            <form className="card glass-card stack" onSubmit={verifyEmailCode}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div className="round-title" style={{ margin: 0 }}>Verify email address</div>
                  <p className="muted small" style={{ margin: "2px 0 0" }}>
                    Confirm ownership of <strong>{user?.email}</strong> to secure account recovery and job publishing.
                  </p>
                </div>
                <button type="button" className="btn ghost small-btn" disabled={otpBusy} onClick={sendVerificationCode}>
                  Send code
                </button>
              </div>
              <div className="row" style={{ gap: 8, alignItems: "center" }}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit email code"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  style={{ flex: 1, marginBottom: 0 }}
                  required
                />
                <button className="btn small-btn" disabled={otpBusy || otpCode.trim().length < 6}>
                  {otpBusy ? "Verifying..." : "Verify email"}
                </button>
              </div>
            </form>
          )}
          <form className="card glass-card stack" onSubmit={changePassword}>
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
        </div>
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
            <button type="button" className="btn ghost small-btn" onClick={exportMyData}>
              Download my data (.json)
            </button>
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
