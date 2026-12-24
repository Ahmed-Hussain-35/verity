import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../AuthContext";
import VerityLogo from "../components/Logo";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function Auth() {
  const { authenticate, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextPath = params.get("next") || "/";
  const [mode, setMode] = useState(params.get("mode") === "register" ? "register" : "login");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "candidate" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const googleBtn = useRef(null);
  const roleRef = useRef("candidate");

  const set = (k) => (e) => {
    setForm({ ...form, [k]: e.target.value });
    if (k === "role") roleRef.current = e.target.value;
  };

  const setRole = (role) => {
    setForm((f) => ({ ...f, role }));
    roleRef.current = role;
  };

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    function init() {
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (resp) => {
          setError("");
          try {
            await googleLogin(resp.credential, roleRef.current);
            navigate(nextPath);
          } catch (err) {
            setError(err.message);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtn.current, {
        theme: "outline",
        size: "large",
        width: 320,
        text: "continue_with",
      });
    }

    if (window.google?.accounts?.id) {
      init();
      return;
    }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = init;
    document.body.appendChild(s);
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await authenticate(mode, form);
      navigate(nextPath);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="card glass-card auth-card fade-in" onSubmit={submit}>
        <Link to="/" className="row" style={{ alignItems: "center", gap: 10, textDecoration: "none", marginBottom: 6 }}>
          <VerityLogo size={36} />
          <h1 className="brand">Verity</h1>
        </Link>
        <p className="muted small" style={{ marginTop: 0 }}>
          AI interviewing &amp; structured hiring platform
        </p>

        <div className="seg-toggle" role="tablist" aria-label="Account role">
          <div className={`seg-slider ${form.role === "recruiter" ? "right" : ""}`} />
          <button
            type="button"
            className={`seg-btn ${form.role === "candidate" ? "on" : ""}`}
            onClick={() => setRole("candidate")}
          >
            Candidate
          </button>
          <button
            type="button"
            className={`seg-btn ${form.role === "recruiter" ? "on" : ""}`}
            onClick={() => setRole("recruiter")}
          >
            Recruiter
          </button>
        </div>

        <div className="google-wrap" ref={googleBtn}></div>
        <div className="divider"><span>or use email</span></div>

        {mode === "register" && (
          <input placeholder="Full name" value={form.name} onChange={set("name")} required />
        )}
        <input type="email" placeholder="Email" value={form.email} onChange={set("email")} required />
        <input
          type="password"
          placeholder="Password (min 6 characters)"
          value={form.password}
          onChange={set("password")}
          required
        />

        {mode === "login" && (
          <div style={{ textAlign: "right", margin: "-4px 0 10px" }}>
            <Link className="muted small" to="/forgot-password">Forgot password?</Link>
          </div>
        )}

        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy}>
          {busy ? "Please wait..." : mode === "login" ? "Log in" : "Create account"}
        </button>

        <p className="muted switch">
          {mode === "login" ? "New here? " : "Already have an account? "}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              setError("");
              setMode(mode === "login" ? "register" : "login");
            }}
          >
            {mode === "login" ? "Create an account" : "Log in"}
          </a>
        </p>
      </form>
    </div>
  );
}
