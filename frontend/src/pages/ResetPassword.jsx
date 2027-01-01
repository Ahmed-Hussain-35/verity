import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import VerityLogo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";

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
      <div className="auth-theme-corner"><ThemeToggle /></div>
      <div className="stack" style={{ width: "100%", maxWidth: 420, alignItems: "center", gap: 18 }}>
        <Link to="/" className="brand-link">
          <VerityLogo size={32} />
          <span className="brand" style={{ fontSize: "1.55rem" }}>Verity</span>
        </Link>
        <form className="account-panel stack fade-in" onSubmit={submit}>
          <h2 className="panel-heading" style={{ fontSize: "1.45rem" }}>Choose a new password</h2>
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
              <button className="btn panel-submit" disabled={busy || done}>
                {busy ? "Updating..." : "Update password →"}
              </button>
            </>
          )}
          <p className="muted switch" style={{ margin: 0 }}>
            <Link to="/login">← Back to sign in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
