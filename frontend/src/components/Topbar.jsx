import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import { api } from "../api";
import VerityLogo from "./Logo";
import ThemeToggle from "./ThemeToggle";

export default function Topbar() {
  const { user, logout } = useAuth();
  const { toast } = useUI();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [updatesLoading, setUpdatesLoading] = useState(false);
  const [updateApps, setUpdateApps] = useState([]);
  const bellWrapRef = useRef(null);
  const updatesOpenRef = useRef(false);
  updatesOpenRef.current = updatesOpen;

  useEffect(() => {
    if (user?.role !== "candidate") return;
    let active = true;
    const loadUnread = () =>
      api("/api/applications/unread-count")
        .then((d) => {
          if (active) setUnreadCount(d?.count || 0);
        })
        .catch(() => {});
    const onUpdatesChanged = () => {
      loadUnread();
      if (updatesOpenRef.current) loadUpdatesList();
    };
    loadUnread();
    const timer = setInterval(loadUnread, 15000);
    window.addEventListener("verity-updates-changed", onUpdatesChanged);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("verity-updates-changed", onUpdatesChanged);
    };
  }, [user?.role, pathname]);

  useEffect(() => {
    if (!updatesOpen && !menuOpen) return;
    function onDocClick(e) {
      if (bellWrapRef.current && !bellWrapRef.current.contains(e.target)) {
        setUpdatesOpen(false);
        setMenuOpen(false);
      }
    }
    function onKey(e) {
      if (e.key === "Escape") {
        setUpdatesOpen(false);
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [updatesOpen, menuOpen]);

  async function loadUpdatesList() {
    setUpdatesLoading(true);
    try {
      const list = await api("/api/applications/mine");
      const relevant = (list || [])
        .filter(
          (a) =>
            a.status === "shortlisted" ||
            a.status === "rejected" ||
            (a.status === "eligible" && (a.retakeCount || 0) > 0) ||
            a.retakeRequest?.pending ||
            a.retakeRequest?.declinedReason ||
            a.decision?.decidedAt
        )
        .sort((a, b) => {
          const ua = a.decision?.seenByCandidate === false ? 1 : 0;
          const ub = b.decision?.seenByCandidate === false ? 1 : 0;
          if (ua !== ub) return ub - ua;
          const ta = new Date(a.decision?.decidedAt || a.retakeRequest?.requestedAt || a.updatedAt).getTime();
          const tb = new Date(b.decision?.decidedAt || b.retakeRequest?.requestedAt || b.updatedAt).getTime();
          return tb - ta;
        });
      setUpdateApps(relevant);
    } catch {
    } finally {
      setUpdatesLoading(false);
    }
  }

  function toggleUpdates() {
    setMenuOpen(false);
    setUpdatesOpen((open) => {
      const next = !open;
      if (next) loadUpdatesList();
      return next;
    });
  }

  async function markSeen(applicationId) {
    try {
      await api("/api/applications/mine/mark-seen", {
        method: "POST",
        body: applicationId ? { applicationId } : {},
      });
      setUpdateApps((prev) =>
        prev.map((a) =>
          !applicationId || a._id === applicationId
            ? { ...a, decision: { ...a.decision, seenByCandidate: true } }
            : a
        )
      );
      window.dispatchEvent(new Event("verity-updates-changed"));
    } catch {}
  }

  const fmtDate = (d) =>
    d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";

  const initials = (user?.name || "V")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  function openByCode(e) {
    e.preventDefault();
    const raw = joinCode.trim();
    if (!raw) return;
    const match = raw.match(/\/jobs\/([^/?#]+)/i);
    const clean = (match ? decodeURIComponent(match[1]) : raw).trim().toUpperCase();
    if (!clean) return;
    setMenuOpen(false);
    setJoinCode("");
    navigate(`/jobs/${encodeURIComponent(clean)}`);
  }

  return (
    <header className="topbar sticky-nav no-print" ref={bellWrapRef}>
      <Link className="brand-link" to="/">
        <VerityLogo size={26} />
        <span className="brand">Verity</span>
      </Link>

      <div className="topbar-right desktop-only-flex">
        <form className="nav-code-form" onSubmit={openByCode} role="search" aria-label="Search job by invite code">
          <svg className="nav-code-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            className="nav-code-input"
            placeholder="Job ID (VRT-XXXX)"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            aria-label="Job ID code"
          />
          {joinCode.trim() && (
            <button type="submit" className="nav-code-go">Go</button>
          )}
        </form>

        <Link className={`btn ghost small-btn ${pathname === "/dashboard" ? "nav-active" : ""}`} to="/dashboard">
          Dashboard
        </Link>
        <Link className={`btn ghost small-btn ${pathname === "/roles" ? "nav-active" : ""}`} to="/roles">
          Open Roles
        </Link>
        <ThemeToggle compact />
        {user?.role === "candidate" && (
          <>
            <Link className={`btn ghost small-btn ${pathname === "/proctor-lab" ? "nav-active" : ""}`} to="/proctor-lab">
              Calibrate
            </Link>
            <Link className={`btn ghost small-btn ${pathname === "/test-mode" ? "nav-active" : ""}`} to="/test-mode">
              Test Mode
            </Link>
            <button
              type="button"
              className={`notif-bell-btn ${unreadCount > 0 ? "has-unread" : ""} ${updatesOpen ? "nav-active" : ""}`}
              onClick={toggleUpdates}
              aria-label="Hiring and application updates"
              aria-expanded={updatesOpen}
              title={unreadCount > 0 ? `${unreadCount} unread update(s)` : "Updates"}
            >
              <svg className="bell-svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadCount > 0 && (
                <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
              )}
            </button>
          </>
        )}
        <Link
          className={`avatar-pill ${pathname === "/profile" ? "nav-active" : ""}`}
          to="/profile"
          title={`${user.name} (${user.role})`}
        >
          <span className="avatar-dot">{initials}</span>
          <span className="avatar-name">{user.name}</span>
        </Link>
        <button className="btn ghost small-btn" onClick={logout}>
          Log out
        </button>
      </div>

      <div className="mobile-only-flex" style={{ gap: 8, alignItems: "center" }}>
        <ThemeToggle compact />
        {user?.role === "candidate" && (
          <button
            type="button"
            className={`notif-bell-btn ${unreadCount > 0 ? "has-unread" : ""}`}
            onClick={toggleUpdates}
            aria-label="Hiring and application updates"
            aria-expanded={updatesOpen}
          >
            <svg className="bell-svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
            )}
          </button>
        )}
        <Link className="avatar-pill" to="/profile" title={user.name}>
          <span className="avatar-dot">{initials}</span>
        </Link>
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Toggle workspace menu"
          onClick={() => {
            setUpdatesOpen(false);
            setMenuOpen((o) => !o);
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {menuOpen ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
        </button>
      </div>

      {updatesOpen && user?.role === "candidate" && (
        <div className="notif-popover fade-in" role="dialog" aria-label="Updates mini window">
          <div className="notif-popover-head">
            <div className="row" style={{ gap: 8, alignItems: "center" }}>
              <strong style={{ fontSize: "0.98rem" }}>Updates</strong>
              {unreadCount > 0 && <span className="chip ok">{unreadCount} new</span>}
            </div>
            <div className="row" style={{ gap: 6, alignItems: "center" }}>
              {unreadCount > 0 && (
                <button type="button" className="btn ghost small-btn" onClick={() => markSeen()}>
                  Mark all read
                </button>
              )}
              <button
                type="button"
                className="btn ghost small-btn"
                aria-label="Close updates window"
                onClick={() => setUpdatesOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          <div className="notif-popover-body">
            {updatesLoading && updateApps.length === 0 ? (
              <p className="muted small" style={{ margin: "12px 4px" }}>Loading updates...</p>
            ) : updateApps.length === 0 ? (
              <p className="muted small" style={{ margin: "12px 4px" }}>
                No hiring decisions or retake updates yet.
              </p>
            ) : (
              updateApps.map((a) => {
                const company = a.job?.company || "Hiring team";
                const title = a.job?.title || "Role";
                const isShortlisted = a.status === "shortlisted";
                const isRejected = a.status === "rejected";
                const isRetakeApproved = a.status === "eligible" && (a.retakeCount || 0) > 0;
                const isUnread = a.decision?.seenByCandidate === false;
                const updatedAt = a.decision?.decidedAt || a.retakeRequest?.requestedAt || a.updatedAt;

                return (
                  <div
                    key={a._id}
                    className={`notif-item ${isUnread ? "unread" : ""}`}
                  >
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div className="row" style={{ gap: 6, alignItems: "center" }}>
                        <span
                          className={`chip ${
                            isShortlisted || isRetakeApproved
                              ? "ok"
                              : isRejected || a.retakeRequest?.declinedReason
                              ? "warn"
                              : "accent"
                          }`}
                        >
                          {isShortlisted
                            ? "Shortlisted"
                            : isRejected
                            ? "Not selected"
                            : isRetakeApproved
                            ? `Retake #${(a.retakeCount || 0) + 1}`
                            : a.retakeRequest?.pending
                            ? "Retake Pending"
                            : a.retakeRequest?.declinedReason
                            ? "Retake Declined"
                            : "Update"}
                        </span>
                        {updatedAt && <span className="muted small">{fmtDate(updatedAt)}</span>}
                      </div>
                      {isUnread && (
                        <button
                          type="button"
                          className="btn ghost small-btn"
                          style={{ padding: "2px 8px", fontSize: "0.74rem" }}
                          onClick={() => markSeen(a._id)}
                        >
                          Mark read
                        </button>
                      )}
                    </div>

                    <div style={{ fontWeight: 600, fontSize: "0.9rem", marginTop: 6 }}>
                      {title} <span className="muted" style={{ fontWeight: 400 }}>· {company}</span>
                    </div>

                    {a.decision?.candidateMessage && (
                      <p className="small" style={{ margin: "5px 0 0", color: "var(--text)" }}>
                        {a.decision.candidateMessage}
                      </p>
                    )}
                    {!a.decision?.candidateMessage && isShortlisted && (
                      <p className="small" style={{ margin: "5px 0 0" }}>
                        You have been shortlisted. The hiring team will share next steps.
                      </p>
                    )}
                    {!a.decision?.candidateMessage && isRejected && (
                      <p className="muted small" style={{ margin: "5px 0 0" }}>
                        The hiring team is moving forward with other candidates for this role.
                      </p>
                    )}
                    {a.retakeRequest?.pending && (
                      <p className="muted small" style={{ margin: "5px 0 0" }}>
                        Retake request pending recruiter review: "{a.retakeRequest.reason}"
                      </p>
                    )}
                    {!a.retakeRequest?.pending && a.retakeRequest?.declinedReason && (
                      <p className="muted small" style={{ margin: "5px 0 0" }}>
                        Retake declined: "{a.retakeRequest.declinedReason}"
                      </p>
                    )}

                    {(isRetakeApproved || a.decision?.contactEmail) && (
                      <div className="actions" style={{ marginTop: 8 }}>
                        {isRetakeApproved && (
                          <Link
                            className="btn small-btn"
                            to={`/lobby/${a._id}`}
                            onClick={() => setUpdatesOpen(false)}
                          >
                            Start Retake #{(a.retakeCount || 0) + 1} →
                          </Link>
                        )}
                        {a.decision?.contactEmail && (
                          <>
                            <a
                              className="btn small-btn"
                              href={`mailto:${encodeURIComponent(a.decision.contactEmail)}?subject=${encodeURIComponent(`Next steps: ${title} at ${company}`)}`}
                            >
                              Reply to {a.decision.contactEmail}
                            </a>
                            <button
                              type="button"
                              className="btn ghost small-btn"
                              onClick={() => {
                                if (!navigator.clipboard?.writeText) {
                                  toast(a.decision.contactEmail, "info");
                                  return;
                                }
                                navigator.clipboard.writeText(a.decision.contactEmail).then(
                                  () => toast("Recruiter email copied", "ok"),
                                  () => toast(a.decision.contactEmail, "info")
                                );
                              }}
                            >
                              Copy email
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {menuOpen && (
        <div className="mobile-drawer topbar-drawer">
          <form className="nav-code-form nav-code-form-mobile" onSubmit={openByCode} role="search">
            <svg className="nav-code-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              className="nav-code-input"
              placeholder="Search Job ID (VRT-XXXX)"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
            />
            <button type="submit" className="nav-code-go">Go</button>
          </form>
          <Link to="/dashboard" onClick={() => setMenuOpen(false)}>Dashboard</Link>
          <Link to="/roles" onClick={() => setMenuOpen(false)}>Open Roles</Link>
          {user?.role === "candidate" && (
            <>
              <Link to="/proctor-lab" onClick={() => setMenuOpen(false)}>Calibrate</Link>
              <Link to="/test-mode" onClick={() => setMenuOpen(false)}>Test Mode</Link>
            </>
          )}
          <Link to="/profile" onClick={() => setMenuOpen(false)}>Profile</Link>
          <button type="button" className="btn ghost small-btn" style={{ marginTop: 6 }} onClick={() => { setMenuOpen(false); logout(); }}>
            Log out
          </button>
        </div>
      )}
    </header>
  );
}
