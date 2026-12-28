import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { api } from "../api";
import VerityLogo from "./Logo";

export default function Topbar() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (user?.role !== "candidate") return;
    let active = true;
    const loadUnread = () =>
      api("/api/applications/unread-count")
        .then((d) => {
          if (active) setUnreadCount(d?.count || 0);
        })
        .catch(() => {});
    loadUnread();
    const timer = setInterval(loadUnread, 15000);
    window.addEventListener("verity-updates-changed", loadUnread);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("verity-updates-changed", loadUnread);
    };
  }, [user?.role, pathname]);

  const initials = (user?.name || "V")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  function openByCode(e) {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    setMenuOpen(false);
    setJoinCode("");
    navigate(`/jobs/${encodeURIComponent(clean)}`);
  }

  return (
    <header className="topbar sticky-nav no-print">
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
        {user?.role === "candidate" && unreadCount > 0 && (
          <Link
            className="chip ok"
            style={{ textDecoration: "none", fontWeight: 600 }}
            to="/dashboard?tab=applications"
            title="View new hiring decision updates"
          >
            ● {unreadCount} {unreadCount === 1 ? "Decision Update" : "Decision Updates"}
          </Link>
        )}
        <Link className={`btn ghost small-btn ${pathname === "/roles" ? "nav-active" : ""}`} to="/roles">
          Open Roles
        </Link>
        {user?.role === "candidate" && (
          <>
            <Link className={`btn ghost small-btn ${pathname === "/proctor-lab" ? "nav-active" : ""}`} to="/proctor-lab">
              Calibrate
            </Link>
            <Link className={`btn ghost small-btn ${pathname === "/test-mode" ? "nav-active" : ""}`} to="/test-mode">
              Test Mode
            </Link>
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
        <Link className="avatar-pill" to="/profile" title={user.name}>
          <span className="avatar-dot">{initials}</span>
        </Link>
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Toggle workspace menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {menuOpen ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
        </button>
      </div>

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
          {user?.role === "candidate" && unreadCount > 0 && (
            <Link to="/dashboard?tab=applications" onClick={() => setMenuOpen(false)}>
              Decision Updates ({unreadCount})
            </Link>
          )}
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
