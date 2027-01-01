import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import VerityLogo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const r = await api("/api/auth/forgot-password", { method: "POST", body: { email } });
      setMsg(r.message || "Reset link sent.");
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
          <h2 className="panel-heading" style={{ fontSize: "1.45rem" }}>Reset password</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Enter your email and we will send a 15-minute password reset link.
          </p>
          <input
            type="email"
            placeholder="Account email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          {error && <div className="error">{error}</div>}
          {msg && <div className="ok-box">{msg}</div>}
          <button className="btn panel-submit" disabled={busy}>
            {busy ? "Sending..." : "Send reset link →"}
          </button>
          <p className="muted switch" style={{ margin: 0 }}>
            <Link to="/login">← Back to sign in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
