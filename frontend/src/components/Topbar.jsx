import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import VerityLogo from "./Logo";

export default function Topbar() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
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
      <div className="topbar-right">
        <Link className={`btn ghost small-btn ${pathname === "/" ? "nav-active" : ""}`} to="/">
          Dashboard
        </Link>
        <Link
          className={`btn ghost small-btn ${pathname === "/roles" ? "nav-active" : ""}`}
          to="/roles"
        >
          Open Roles
        </Link>
        <Link
          className={`btn ghost small-btn hide-mobile ${pathname === "/proctor-lab" ? "nav-active" : ""}`}
          to="/proctor-lab"
        >
          Calibrate
        </Link>
        <Link
          className={`btn ghost small-btn hide-mobile ${pathname === "/test-mode" ? "nav-active" : ""}`}
          to="/test-mode"
        >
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
    </header>
  );
}
