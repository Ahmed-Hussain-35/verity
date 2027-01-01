import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useUI } from "../UIContext";
import VerityLogo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";

export default function OAuthCallback({ mode = "oauth" }) {
  const [params] = useSearchParams();
  const { completeOAuth, completeSebHandoff } = useAuth();
  const { toast } = useUI();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    const err = params.get("oauth_error");
    if (err) {
      setError(err);
      return;
    }
    const code = params.get("code");
    if (!code) {
      setError(mode === "seb" ? "Missing SEB launch ticket." : "Missing OAuth verification code.");
      return;
    }

    const runner = mode === "seb" ? completeSebHandoff(code) : completeOAuth(code);
    runner
      .then((data) => {
        if (mode === "seb") {
          toast("Safe Exam Browser session active", "ok");
        } else {
          const label = data.provider === "linkedin" ? "LinkedIn" : data.provider === "github" ? "GitHub" : "Account";
          if (data.mode === "connect") {
            toast(`${label} verified and connected`, "ok");
          }
        }
        navigate(data.next || "/dashboard", { replace: true });
      })
      .catch((e) => setError(e.message || "Authentication failed."));
  }, [params, completeOAuth, completeSebHandoff, mode, navigate, toast]);

  return (
    <div className="auth-wrap">
      <div className="auth-theme-corner"><ThemeToggle /></div>
      <div className="stack" style={{ width: "100%", maxWidth: 420, alignItems: "center", gap: 16 }}>
        <Link to="/" className="brand-link">
          <VerityLogo size={30} />
          <span className="brand" style={{ fontSize: "1.45rem" }}>Verity</span>
        </Link>
        <div className="card glass-card stack" style={{ width: "100%", textAlign: "center" }}>
          {error ? (
            <>
              <div className="error" style={{ margin: 0, textAlign: "left" }}>{error}</div>
              <div className="actions" style={{ justifyContent: "center" }}>
                <Link className="btn small-btn" to="/login">Back to login</Link>
                <Link className="btn ghost small-btn" to="/profile">Go to profile</Link>
              </div>
            </>
          ) : (
            <p className="muted" style={{ margin: "12px 0" }}>Completing secure sign-in...</p>
          )}
        </div>
      </div>
    </div>
  );
}
