import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext";

export default function Topbar() {
  const { user, logout } = useAuth();
  return (
    <header className="topbar no-print">
      <Link className="brand" to="/" style={{ textDecoration: "none" }}>
        Verity
      </Link>
      <div className="topbar-right">
        <span className="muted small" style={{ margin: 0 }}>
          {user.name} · {user.role}
        </span>
        <Link className="btn ghost small-btn" to="/proctor-lab">
          Calibrate
        </Link>
        <Link className="btn ghost small-btn" to="/test-mode">
          Test Mode
        </Link>
        <Link className="btn ghost small-btn" to="/profile">
          Profile
        </Link>
        <button className="btn ghost small-btn" onClick={logout}>
          Log out
        </button>
      </div>
    </header>
  );
}
