import { Link, useSearchParams } from "react-router-dom";
import VerityLogo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import AuthPanel from "../components/AuthPanel";
import { usePageMeta } from "../utils/usePageMeta";

export default function Auth() {
  const [params] = useSearchParams();
  const nextPath = params.get("next") || "/dashboard";
  const mode = params.get("mode") === "register" ? "register" : "login";
  usePageMeta({
    title: mode === "register" ? "Sign Up — Verity" : "Log In — Verity",
    description: "Sign in or create a free candidate or recruiter account on Verity.",
    path: "/login",
  });

  return (
    <div className="auth-wrap">
      <div className="auth-theme-corner"><ThemeToggle /></div>
      <div className="stack" style={{ width: "100%", maxWidth: 440, alignItems: "center", gap: 18 }}>
        <Link to="/" className="brand-link">
          <VerityLogo size={32} />
          <span className="brand" style={{ fontSize: "1.55rem" }}>Verity</span>
        </Link>
        <AuthPanel initialMode={mode} nextPath={nextPath} />
      </div>
    </div>
  );
}
