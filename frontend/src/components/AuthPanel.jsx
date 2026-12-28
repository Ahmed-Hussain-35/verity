import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function AuthPanel({ initialMode = "login", nextPath = "/dashboard", showBrand = false }) {
  const { authenticate, googleLogin } = useAuth();
  const navigate = useNavigate();
  const safeNext = nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/dashboard";
  const [mode, setMode] = useState(initialMode === "register" ? "register" : "login");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "candidate" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const googleBtn = useRef(null);
  const roleRef = useRef("candidate");

  useEffect(() => {
    setMode(initialMode === "register" ? "register" : "login");
  }, [initialMode]);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (k === "role") roleRef.current = e.target.value;
  };

  const setRole = (role) => {
    setForm((f) => ({ ...f, role }));
    roleRef.current = role;
  };

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !googleBtn.current) return;

    function init() {
      if (!googleBtn.current) return;
      googleBtn.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (resp) => {
          setError("");
          try {
            await googleLogin(resp.credential, roleRef.current);
            navigate(safeNext);
          } catch (err) {
            setError(err.message);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtn.current, {
        theme: "filled_black",
        size: "large",
        width: 340,
        text: "continue_with",
      });
    }

    if (window.google?.accounts?.id) {
      init();
      return;
    }
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", init);
      return () => existing.removeEventListener("load", init);
    }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = init;
    document.body.appendChild(s);
  }, [googleLogin, navigate, nextPath]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await authenticate(mode, form);
      navigate(safeNext);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="account-panel fade-in" onSubmit={submit}>
      {showBrand && (
        <div className="muted small" style={{ margin: "0 0 6px" }}>
          Verity Workspace
        </div>
      )}

      <h2 className="panel-heading">
        {mode === "login" ? "Welcome back" : "Create account"}
      </h2>
      <p className="muted small" style={{ margin: "0 0 18px" }}>
        {mode === "login" ? "New to Verity? " : "Already have an account? "}
        <a
          href="#auth"
          onClick={(e) => {
            e.preventDefault();
            setError("");
            setMode(mode === "login" ? "register" : "login");
          }}
        >
          {mode === "login" ? "Create account" : "Sign in"}
        </a>
      </p>

      {mode === "register" && (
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
      )}

      {mode === "register" && (
        <>
          <label className="field-caption">Full name</label>
          <input
            placeholder="Alex Morgan"
            value={form.name}
            onChange={set("name")}
            required
          />
        </>
      )}

      <label className="field-caption">Email address</label>
      <div className="input-icon-wrap">
        <svg className="input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect width="20" height="16" x="2" y="4" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
        <input
          type="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={set("email")}
          required
        />
      </div>

      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <label className="field-caption" style={{ marginBottom: 0 }}>Password</label>
        {mode === "login" && (
          <Link className="small" style={{ color: "var(--accent)", fontSize: "0.8rem" }} to="/forgot-password">
            Forgot password?
          </Link>
        )}
      </div>
      <div className="input-icon-wrap">
        <svg className="input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
        <input
          type="password"
          placeholder={mode === "login" ? "Enter your password" : "Min 6 characters"}
          value={form.password}
          onChange={set("password")}
          required
        />
      </div>

      {error && <div className="error" style={{ marginTop: 4 }}>{error}</div>}

      <button className="btn panel-submit" disabled={busy}>
        {busy ? "Please wait..." : mode === "login" ? "Sign in →" : "Create account →"}
      </button>

      {GOOGLE_CLIENT_ID && (
        <>
          <div className="divider"><span>or</span></div>
          <div className="google-wrap" ref={googleBtn} />
        </>
      )}
    </form>
  );
}
