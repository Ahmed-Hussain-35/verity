import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Auth from "./pages/Auth";
import RecruiterHome from "./pages/RecruiterHome";
import CandidateHome from "./pages/CandidateHome";
import Lobby from "./pages/Lobby";
import InterviewRoom from "./pages/InterviewRoom";
import InterviewReport from "./pages/InterviewReport";

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted center">Loading...</p>;

  const guard = (el) => (user ? el : <Navigate to="/login" />);
  const Home = user?.role === "recruiter" ? RecruiterHome : CandidateHome;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" /> : <Auth />} />
      <Route path="/" element={guard(<Home />)} />
      <Route path="/lobby/:applicationId" element={guard(<Lobby />)} />
      <Route path="/interview/:id" element={guard(<InterviewRoom />)} />
      <Route path="/interview/:id/report" element={guard(<InterviewReport />)} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}