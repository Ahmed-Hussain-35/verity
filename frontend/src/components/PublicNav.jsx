import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import VerityLogo from "./Logo";

export default function PublicNav() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const is = (p) => (pathname === p ? "active" : "");
  const initials = (user?.name || "V")
    .split(/\s+/)
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="landing-bar">
      <div className="landing-inner landing-bar-inner">
        <Link className="brand-link" to="/" onClick={() => setMenuOpen(false)}>
          <VerityLogo size={28} />
          <span className="brand">Verity</span>
        </Link>

        <nav className="landing-nav desktop-only-flex" aria-label="Primary navigation">
          <Link className={is("/")} to="/">Home</Link>
          <Link className={is("/roles")} to="/roles">Jobs</Link>
          <a href="/#features">Features</a>
          <Link className={is("/platform")} to="/platform">How it works</Link>
          <Link className={is("/faq")} to="/faq">FAQ</Link>
        </nav>

        <div className="landing-nav-actions desktop-only-flex">
          {user ? (
            <>
              <Link className="btn ghost small-btn" to="/">Dashboard</Link>
              <button type="button" className="btn ghost small-btn" onClick={logout}>Log out</button>
              <Link className="avatar-pill" to="/profile" title={user.name}>
                <span className="avatar-dot">{initials}</span>
              </Link>
            </>
          ) : (
            <>
              <Link className="btn ghost small-btn" to="/login">Login</Link>
              <Link className="btn small-btn" to="/login?mode=register">Get Started</Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {menuOpen ? (
              <path d="M18 6 6 18M6 6l12 12" />
            ) : (
              <path d="M4 6h16M4 12h16M4 18h16" />
            )}
          </svg>
        </button>
      </div>

      {menuOpen && (
        <div className="mobile-drawer" onClick={() => setMenuOpen(false)}>
          <Link className={is("/")} to="/">Home</Link>
          <Link className={is("/roles")} to="/roles">Jobs</Link>
          <a href="/#features">Features</a>
          <Link className={is("/platform")} to="/platform">How it works</Link>
          <Link className={is("/faq")} to="/faq">FAQ</Link>
          <div className="mobile-drawer-actions">
            {user ? (
              <>
                <Link className="btn small-btn" to="/">Dashboard</Link>
                <Link className="btn ghost small-btn" to="/profile">Profile</Link>
                <button type="button" className="btn ghost small-btn" onClick={logout}>Log out</button>
              </>
            ) : (
              <>
                <Link className="btn ghost small-btn" to="/login">Login</Link>
                <Link className="btn small-btn" to="/login?mode=register">Get Started</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
