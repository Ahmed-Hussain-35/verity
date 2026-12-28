import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import VerityLogo from "./Logo";

export default function Topbar() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const initials = (user?.name || "V")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="topbar sticky-nav no-print">
      <Link className="brand-link" to="/">
        <VerityLogo size={26} />
        <span className="brand">Verity</span>
      </Link>

      <div className="topbar-right desktop-only-flex">
        <Link className={`btn ghost small-btn ${pathname === "/" ? "nav-active" : ""}`} to="/">
          Dashboard
        </Link>
        <Link className={`btn ghost small-btn ${pathname === "/roles" ? "nav-active" : ""}`} to="/roles">
          Open Roles
        </Link>
        <Link className={`btn ghost small-btn ${pathname === "/proctor-lab" ? "nav-active" : ""}`} to="/proctor-lab">
          Calibrate
        </Link>
        <Link className={`btn ghost small-btn ${pathname === "/test-mode" ? "nav-active" : ""}`} to="/test-mode">
          Test Mode
        </Link>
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
        <div className="mobile-drawer topbar-drawer" onClick={() => setMenuOpen(false)}>
          <Link to="/">Dashboard</Link>
          <Link to="/roles">Open Roles</Link>
          <Link to="/profile">Profile</Link>
          <button type="button" className="btn ghost small-btn" style={{ marginTop: 6 }} onClick={logout}>
            Log out
          </button>
        </div>
      )}
    </header>
  );
}
