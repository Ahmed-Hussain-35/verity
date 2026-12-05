import { useAuth } from "../AuthContext";

export default function Topbar() {
  const { user, logout } = useAuth();
  return (
    <header className="topbar">
      <span className="brand">Verity</span>
      <div className="topbar-right">
        <span className="muted">
          {user.name} · {user.role}
        </span>
        <button className="btn ghost" onClick={logout}>Log out</button>
      </div>
    </header>
  );
}