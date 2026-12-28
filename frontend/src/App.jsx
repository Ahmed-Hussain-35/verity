import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Landing from "./pages/Landing";
import Platform from "./pages/Platform";
import OpenRoles from "./pages/OpenRoles";
import FaqPage from "./pages/FaqPage";
import Privacy from "./Privacy";
import Auth from "./pages/Auth";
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

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted center">Loading...</p>;

  const guard = (el, role) => {
    if (!user) return <Navigate to="/login" />;
    if (role && user.role !== role) return <Navigate to="/" />;
    return el;
  };
  const Home = user?.role === "recruiter" ? RecruiterHome : CandidateHome;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" /> : <Auth />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={user ? <Home /> : <Landing />} />
      <Route path="/platform" element={<Platform />} />
      <Route path="/roles" element={<OpenRoles />} />
      <Route path="/faq" element={<FaqPage />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/jobs/:idOrCode" element={<JobPublic />} />
      <Route path="/profile" element={guard(<Profile />)} />
      <Route path="/proctor-lab" element={guard(<ProctorLab />)} />
      <Route path="/test-mode" element={guard(<TestMode />)} />
      <Route path="/jobs/:jobId/applicants" element={guard(<Applicants />, "recruiter")} />
      <Route path="/applications/:id" element={guard(<ApplicantDetail />, "recruiter")} />
      <Route path="/lobby/:applicationId" element={guard(<Lobby />, "candidate")} />
      <Route path="/lobby/interview/:interviewId" element={guard(<Lobby />, "candidate")} />
      <Route path="/interview/:id" element={guard(<InterviewRoom />, "candidate")} />
      <Route path="/interview/:id/report" element={guard(<InterviewReport />, "candidate")} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}
