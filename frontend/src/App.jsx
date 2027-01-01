import { Routes, Route, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "./AuthContext";
import ErrorBoundary from "./components/ErrorBoundary";
import Landing from "./pages/Landing";
import Platform from "./pages/Platform";
import OpenRoles from "./pages/OpenRoles";
import FaqPage from "./pages/FaqPage";
import Privacy from "./Privacy";
import Auth from "./pages/Auth";
import OAuthCallback from "./pages/OAuthCallback";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import RecruiterHome from "./pages/RecruiterHome";
import Applicants from "./pages/Applicants";
import ApplicantDetail from "./pages/ApplicantDetail";
import CandidateHome from "./pages/CandidateHome";
import JobPublic from "./pages/JobPublic";
import Profile from "./pages/Profile";
import ProctorLab from "./pages/ProctorLab";
import TestMode from "./pages/TestMode";
import Lobby from "./pages/Lobby";
import InterviewRoom from "./pages/InterviewRoom";
import InterviewReport from "./pages/InterviewReport";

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
    <Routes>
      <Route path="/login" element={<LoginRoute user={user} />} />
      <Route path="/oauth/callback" element={isolate(<OAuthCallback />, "OAuth Sign In")} />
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
  );
}
