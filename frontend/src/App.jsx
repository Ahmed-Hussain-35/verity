import { Suspense, lazy } from "react";
import { Routes, Route, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "./AuthContext";
import ErrorBoundary from "./components/ErrorBoundary";
import Landing from "./pages/Landing";
import Auth from "./pages/Auth";

const Platform = lazy(() => import("./pages/Platform"));
const OpenRoles = lazy(() => import("./pages/OpenRoles"));
const FaqPage = lazy(() => import("./pages/FaqPage"));
const Privacy = lazy(() => import("./Privacy"));
const OAuthCallback = lazy(() => import("./pages/OAuthCallback"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const RecruiterHome = lazy(() => import("./pages/RecruiterHome"));
const Applicants = lazy(() => import("./pages/Applicants"));
const ApplicantDetail = lazy(() => import("./pages/ApplicantDetail"));
const CandidateHome = lazy(() => import("./pages/CandidateHome"));
const JobPublic = lazy(() => import("./pages/JobPublic"));
const Profile = lazy(() => import("./pages/Profile"));
const ProctorLab = lazy(() => import("./pages/ProctorLab"));
const TestMode = lazy(() => import("./pages/TestMode"));
const Lobby = lazy(() => import("./pages/Lobby"));
const InterviewRoom = lazy(() => import("./pages/InterviewRoom"));
const InterviewReport = lazy(() => import("./pages/InterviewReport"));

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
