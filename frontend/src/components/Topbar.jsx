import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import VerityLogo from "./Logo";

export default function Topbar() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();

  return (
    <header className="topbar sticky-nav no-print">
      <Link className="row" to="/" style={{ alignItems: "center", gap: 10, textDecoration: "none" }}>
        <VerityLogo size={30} />
        <span className="brand">Verity</span>
      </Link>
      <div className="topbar-right">
        <span className="chip">{user.name} · {user.role}</span>
        <Link className={`btn ghost small-btn ${pathname === "/" ? "nav-active" : ""}`} to="/">
          Dashboard
        </Link>
        <Link
          className={`btn ghost small-btn ${pathname === "/proctor-lab" ? "nav-active" : ""}`}
          to="/proctor-lab"
        >
          Calibrate
        </Link>
        <Link
          className={`btn ghost small-btn ${pathname === "/test-mode" ? "nav-active" : ""}`}
          to="/test-mode"
        >
          Test Mode
        </Link>
        <Link
          className={`btn ghost small-btn ${pathname === "/profile" ? "nav-active" : ""}`}
          to="/profile"
        >
          Profile
        </Link>
        <button className="btn ghost small-btn" onClick={logout}>
          Log out
        </button>
      </div>
    </header>
  );
}
