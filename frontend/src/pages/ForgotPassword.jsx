import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import VerityLogo from "../components/Logo";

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
      <form className="card glass-card auth-card stack fade-in" onSubmit={submit}>
        <div className="row" style={{ alignItems: "center", gap: 10 }}>
          <VerityLogo size={36} />
          <h1 className="brand">Verity</h1>
        </div>
        <h3 style={{ margin: 0 }}>Reset password</h3>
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
        <button className="btn" disabled={busy}>
          {busy ? "Sending..." : "Send reset link"}
        </button>
        <p className="muted switch" style={{ margin: 0 }}>
          <Link to="/login">← Back to log in</Link>
        </p>
      </form>
    </div>
  );
}
