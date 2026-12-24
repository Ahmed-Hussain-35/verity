import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import VerityLogo from "../components/Logo";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/api/auth/reset-password", {
        method: "POST",
        body: { token, newPassword },
      });
      setDone(true);
      setTimeout(() => navigate("/login"), 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="card glass-card auth-card stack fade-in" onSubmit={submit}>
        <div className="row" style={{ alignItems: "center", gap: 10 }}>
          <VerityLogo size={36} />
          <h1 className="brand">Verity</h1>
        </div>
        <h3 style={{ margin: 0 }}>Choose a new password</h3>
        {!token ? (
          <div className="error">Missing reset token. Request a new link from Forgot password.</div>
        ) : (
          <>
            <input
              type="password"
              placeholder="New password (min 6 characters)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            {error && <div className="error">{error}</div>}
            {done && <div className="ok-box">Password updated! Redirecting to login...</div>}
            <button className="btn" disabled={busy || done}>
              {busy ? "Updating..." : "Update password"}
            </button>
          </>
        )}
        <p className="muted switch" style={{ margin: 0 }}>
          <Link to="/login">← Back to log in</Link>
        </p>
      </form>
    </div>
  );
}
