import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Auth from "./pages/Auth";
import RecruiterHome from "./pages/RecruiterHome";
import Applicants from "./pages/Applicants";
import ApplicantDetail from "./pages/ApplicantDetail";
import CandidateHome from "./pages/CandidateHome";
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
      <Route path="/" element={guard(<Home />)} />
      <Route path="/jobs/:jobId/applicants" element={guard(<Applicants />, "recruiter")} />
      <Route path="/applications/:id" element={guard(<ApplicantDetail />, "recruiter")} />
      <Route path="/lobby/:applicationId" element={guard(<Lobby />, "candidate")} />
      <Route path="/interview/:id" element={guard(<InterviewRoom />, "candidate")} />
      <Route path="/interview/:id/report" element={guard(<InterviewReport />, "candidate")} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}