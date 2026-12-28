import { Link } from "react-router-dom";
import Topbar from "./Topbar";

export default function DesktopRequired({ title = "Desktop or laptop required for interviews" }) {
  return (
    <div className="page">
      <Topbar />
      <div className="card glass-card stack" style={{ maxWidth: 560, margin: "40px auto", textAlign: "center", alignItems: "center" }}>
        <span className="chip warn">Mobile Device Detected</span>
        <h2 style={{ margin: "6px 0 4px" }}>{title}</h2>
        <p className="muted" style={{ margin: 0, maxWidth: 440 }}>
          You can browse open roles, update your profile, and submit applications directly from your phone. Live AI interviews require fullscreen mode and webcam calibration on a desktop or laptop computer.
        </p>
        <div className="actions" style={{ justifyContent: "center", marginTop: 8 }}>
          <Link className="btn" to="/dashboard">Back to dashboard</Link>
          <Link className="btn ghost" to="/roles">Browse open roles</Link>
        </div>
      </div>
    </div>
  );
}
