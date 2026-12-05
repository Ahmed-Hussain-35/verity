/*import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Privacy from "./Privacy";

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted center">Loading...</p>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" /> : <Auth />} />
      <Route path="/" element={user ? <Dashboard /> : <Navigate to="/login" />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}
*/

import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import InterviewRoom from "./pages/InterviewRoom";
import InterviewReport from "./pages/InterviewReport";

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted center">Loading...</p>;

  const guard = (el) => (user ? el : <Navigate to="/login" />);

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" /> : <Auth />} />
      <Route path="/" element={guard(<Dashboard />)} />
      <Route path="/interview/:id" element={guard(<InterviewRoom />)} />
      <Route path="/interview/:id/report" element={guard(<InterviewReport />)} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}