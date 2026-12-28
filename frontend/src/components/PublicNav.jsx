import { Link, useLocation } from "react-router-dom";
import VerityLogo from "./Logo";

export default function PublicNav() {
  const { pathname } = useLocation();
  const is = (p) => (pathname === p ? "active" : "");

  return (
    <header className="landing-bar">
      <div className="landing-inner landing-bar-inner">
        <Link className="brand-link" to="/">
          <VerityLogo size={28} />
          <span className="brand">Verity</span>
        </Link>

        <nav className="landing-nav" aria-label="Primary navigation">
          <Link className={is("/")} to="/">Overview</Link>
          <Link className={is("/platform")} to="/platform">Platform</Link>
          <Link className={is("/roles")} to="/roles">Open Roles</Link>
          <Link className={is("/faq")} to="/faq">FAQ</Link>
        </nav>

        <div className="landing-nav-actions">
          <Link className="btn ghost small-btn" to="/login">Sign in</Link>
          <Link className="btn small-btn" to="/login?mode=register">Get started</Link>
        </div>
      </div>
    </header>
  );
}
