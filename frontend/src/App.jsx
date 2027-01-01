import { Suspense, lazy } from "react";
import { Routes, Route, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "./AuthContext";
import ErrorBoundary from "./components/ErrorBoundary";
import Landing from "./pages/Landing";
import Auth from "./pages/Auth";

function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      const mod = await importer();
      try {
        sessionStorage.removeItem("verity_chunk_reload");
      } catch {}
      return mod;
    } catch (err) {
      const msg = String(err?.message || err || "");
      const isChunkErr = /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(
        msg
      );
      if (typeof window !== "undefined" && isChunkErr) {
        let last = "";
        try {
          last = sessionStorage.getItem("verity_chunk_reload") || "";
        } catch {}
        if (last !== window.location.pathname) {
          try {
            sessionStorage.setItem("verity_chunk_reload", window.location.pathname);
          } catch {}
          window.location.reload();
          return new Promise(() => {});
        }
      }
      throw err;
    }
  });
}

const Platform = lazyWithRetry(() => import("./pages/Platform"));
const OpenRoles = lazyWithRetry(() => import("./pages/OpenRoles"));
const FaqPage = lazyWithRetry(() => import("./pages/FaqPage"));
const Privacy = lazyWithRetry(() => import("./Privacy"));
const OAuthCallback = lazyWithRetry(() => import("./pages/OAuthCallback"));
const ForgotPassword = lazyWithRetry(() => import("./pages/ForgotPassword"));
const ResetPassword = lazyWithRetry(() => import("./pages/ResetPassword"));
const RecruiterHome = lazyWithRetry(() => import("./pages/RecruiterHome"));
const Applicants = lazyWithRetry(() => import("./pages/Applicants"));
const ApplicantDetail = lazyWithRetry(() => import("./pages/ApplicantDetail"));
const CandidateHome = lazyWithRetry(() => import("./pages/CandidateHome"));
const JobPublic = lazyWithRetry(() => import("./pages/JobPublic"));
const Profile = lazyWithRetry(() => import("./pages/Profile"));
const ProctorLab = lazyWithRetry(() => import("./pages/ProctorLab"));
const TestMode = lazyWithRetry(() => import("./pages/TestMode"));
const Lobby = lazyWithRetry(() => import("./pages/Lobby"));
const InterviewRoom = lazyWithRetry(() => import("./pages/InterviewRoom"));
const InterviewReport = lazyWithRetry(() => import("./pages/InterviewReport"));

function LoginRoute({ user }) {
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get("next") || "/dashboard";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  return user ? <Navigate to={safeNext} replace /> : <ErrorBoundary title="Sign in"><Auth /></ErrorBoundary>;
}

export default function App() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="muted center">Loading...</p>;

  const isolate = (el, title) => (
    <ErrorBoundary title={title}>{el}</ErrorBoundary>
  );

  const guard = (el, role, title) => {
    if (!user) {
      const next = `${location.pathname}${location.search || ""}`;
      return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
    }
    if (role && user.role !== role) return <Navigate to="/dashboard" />;
    return isolate(el, title);
  };

  const Home = user?.role === "recruiter" ? RecruiterHome : CandidateHome;

  return (
    <Suspense fallback={<p className="muted center">Loading page...</p>}>
      <Routes>
        <Route path="/login" element={<LoginRoute user={user} />} />
      <Route path="/oauth/callback" element={isolate(<OAuthCallback />, "OAuth Sign In")} />
      <Route path="/seb-handoff" element={isolate(<OAuthCallback mode="seb" />, "SEB Session Handoff")} />
      <Route path="/forgot-password" element={isolate(<ForgotPassword />, "Reset password")} />
      <Route path="/reset-password" element={isolate(<ResetPassword />, "Reset password")} />
      <Route path="/" element={isolate(<Landing />, "Home")} />
      <Route path="/dashboard" element={guard(<Home />, null, "Dashboard")} />
      <Route path="/platform" element={isolate(<Platform />, "Platform")} />
      <Route path="/roles" element={isolate(<OpenRoles />, "Open Roles")} />
      <Route path="/faq" element={isolate(<FaqPage />, "FAQ")} />
      <Route path="/privacy" element={isolate(<Privacy />, "Privacy Policy")} />
      <Route path="/jobs/:idOrCode" element={isolate(<JobPublic />, "Role Details")} />
      <Route path="/profile" element={guard(<Profile />, null, "Profile")} />
      <Route path="/proctor-lab" element={guard(<ProctorLab />, "candidate", "Gaze Calibration")} />
      <Route path="/test-mode" element={guard(<TestMode />, "candidate", "Test Mode")} />
      <Route path="/jobs/:jobId/applicants" element={guard(<Applicants />, "recruiter", "Applicants")} />
      <Route path="/applications/:id" element={guard(<ApplicantDetail />, "recruiter", "Candidate Scorecard")} />
      <Route path="/lobby/:applicationId" element={guard(<Lobby />, "candidate", "Interview Lobby")} />
      <Route path="/lobby/interview/:interviewId" element={guard(<Lobby />, "candidate", "Interview Lobby")} />
      <Route path="/interview/:id" element={guard(<InterviewRoom />, "candidate", "Interview Room")} />
      <Route path="/interview/:id/report" element={guard(<InterviewReport />, "candidate", "Interview Report")} />
      <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Suspense>
  );
}
