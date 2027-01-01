import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, API_BASE } from "../api";
import { useAuth } from "../AuthContext";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function AuthPanel({ initialMode = "login", nextPath = "/dashboard", showBrand = false }) {
  const { authenticate, googleLogin } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const safeNext = nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/dashboard";
  const [mode, setMode] = useState(initialMode === "register" ? "register" : "login");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "candidate" });
  const [error, setError] = useState(() => searchParams.get("oauth_error") || "");
  const [busy, setBusy] = useState(false);
  const [oauthProviders, setOauthProviders] = useState({ google: Boolean(GOOGLE_CLIENT_ID), github: false, linkedin: false });
  const googleBtn = useRef(null);
  const roleRef = useRef("candidate");

  useEffect(() => {
    let cancelled = false;
    async function loadProviders() {
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        try {
          const d = await api("/api/auth/oauth/providers");
          if (!cancelled) setOauthProviders((prev) => ({ ...prev, ...d }));
          return;
        } catch {
          if (attempt < 2) await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }
    loadProviders();
    return () => {
      cancelled = true;
    };
  }, []);

  function startOAuthLogin(provider) {
    const label = provider === "linkedin" ? "LinkedIn" : "GitHub";
    if (!oauthProviders[provider]) {
      setError(
        `${label} sign-in is not configured on this server yet (set ${provider.toUpperCase()}_CLIENT_ID and ${provider.toUpperCase()}_CLIENT_SECRET on Render).`
      );
      return;
    }
    if (!API_BASE) {
      setError("API URL is not configured (VITE_API_URL).");
      return;
    }
    window.location.href = `${API_BASE}/api/auth/oauth/${provider}?role=${encodeURIComponent(
      form.role
    )}&next=${encodeURIComponent(safeNext)}`;
  }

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

      {(oauthProviders.github || oauthProviders.linkedin || GOOGLE_CLIENT_ID) && (
        <>
          <div className="divider"><span>or continue with</span></div>
          {(oauthProviders.github || oauthProviders.linkedin) && (
            <div className="oauth-btn-row" style={{ gridTemplateColumns: oauthProviders.github && oauthProviders.linkedin ? "1fr 1fr" : "1fr" }}>
              {oauthProviders.github && (
                <button type="button" className="btn ghost oauth-btn" onClick={() => startOAuthLogin("github")}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5c.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34c-.46-1.16-1.11-1.47-1.11-1.47c-.91-.62.07-.6.07-.6c1 .07 1.53 1.03 1.53 1.03c.87 1.52 2.34 1.07 2.91.83c.09-.65.35-1.09.63-1.34c-2.22-.25-4.55-1.11-4.55-4.92c0-1.11.38-2 1.03-2.71c-.1-.25-.45-1.29.1-2.64c0 0 .84-.27 2.75 1.02c.79-.22 1.65-.33 2.5-.33c.85 0 1.71.11 2.5.33c1.91-1.29 2.75-1.02 2.75-1.02c.55 1.35.2 2.39.1 2.64c.65.71 1.03 1.6 1.03 2.71c0 3.82-2.34 4.66-4.57 4.91c.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
                  </svg>
                  GitHub
                </button>
              )}
              {oauthProviders.linkedin && (
                <button type="button" className="btn ghost oauth-btn" onClick={() => startOAuthLogin("linkedin")}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                  </svg>
                  LinkedIn
                </button>
              )}
            </div>
          )}
          {GOOGLE_CLIENT_ID && <div className="google-wrap" ref={googleBtn} style={{ marginTop: 10 }} />}
        </>
      )}
    </form>
  );
}
