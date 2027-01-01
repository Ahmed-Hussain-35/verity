import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import VerityLogo from "./Logo";
import ThemeToggle from "./ThemeToggle";

export default function PublicNav() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const railRef = useRef(null);

  useEffect(() => {
    let rafId = 0;
    const update = () => {
      rafId = 0;
      const el = railRef.current;
      if (!el) return;
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.max(0, Math.min(1, window.scrollY / max));
      el.style.transform = `scaleX(${pct.toFixed(4)})`;
    };
    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, [pathname]);

  const is = (p) => (pathname === p ? "nav-active" : undefined);

  function goToCode(e) {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    setMenuOpen(false);
    setJoinCode("");
    navigate(`/jobs/${encodeURIComponent(clean)}`);
  }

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
          <Link to="/#features">Features</Link>
          <Link to="/#how-it-works">How it works</Link>
          <Link to="/#pricing">Pricing</Link>
          <Link to="/#testimonials">Testimonials</Link>
        </nav>

        <div className="landing-nav-actions desktop-only-flex">
          <form className="nav-code-form" onSubmit={goToCode} role="search" aria-label="Open job by invite code">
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
              aria-label="Job invite code"
            />
            {joinCode.trim() && (
              <button type="submit" className="nav-code-go">Go</button>
            )}
          </form>

          <ThemeToggle compact />

          {user ? (
            <>
              <Link className="btn ghost small-btn" to="/dashboard">Dashboard</Link>
              <Link className="btn ghost small-btn" to="/profile">Profile</Link>
              <button type="button" className="btn small-btn" onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <Link className="btn ghost small-btn" to="/login">Login</Link>
              <Link className="btn small-btn" to="/login?mode=register">Get Started</Link>
            </>
          )}
        </div>

        <div className="mobile-only-flex" style={{ gap: 8, alignItems: "center" }}>
          <ThemeToggle compact />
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
      </div>

      {menuOpen && (
        <div className="mobile-drawer">
          <form className="nav-code-form nav-code-form-mobile" onSubmit={goToCode} role="search">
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
            <button type="submit" className="nav-code-go">Open</button>
          </form>

          <Link className={is("/")} to="/" onClick={() => setMenuOpen(false)}>Home</Link>
          <Link className={is("/roles")} to="/roles" onClick={() => setMenuOpen(false)}>Jobs</Link>
          <Link to="/#features" onClick={() => setMenuOpen(false)}>Features</Link>
          <Link to="/#how-it-works" onClick={() => setMenuOpen(false)}>How it works</Link>
          <Link to="/#pricing" onClick={() => setMenuOpen(false)}>Pricing</Link>
          <Link to="/#testimonials" onClick={() => setMenuOpen(false)}>Testimonials</Link>
          <Link className={is("/faq")} to="/faq" onClick={() => setMenuOpen(false)}>FAQ</Link>

          <div className="mobile-drawer-actions" onClick={() => setMenuOpen(false)}>
            {user ? (
              <>
                <Link className="btn small-btn" to="/dashboard">Dashboard</Link>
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
      <div ref={railRef} className="scroll-progress-rail" aria-hidden="true" />
    </header>
  );
}
