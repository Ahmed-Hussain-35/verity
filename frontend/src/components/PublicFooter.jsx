import { Link } from "react-router-dom";
import VerityLogo from "./Logo";

export default function PublicFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-inner footer-grid">
        <div className="stack" style={{ gap: 10 }}>
          <Link className="brand-link" to="/">
            <VerityLogo size={24} />
            <span className="brand" style={{ fontSize: "1.18rem" }}>Verity</span>
          </Link>
          <p className="muted small" style={{ margin: 0, maxWidth: 280 }}>
            AI-powered voice interviews, résumé matching, and structured scorecards for modern teams.
          </p>
        </div>

        <div className="footer-cols">
          <div className="footer-col">
            <div className="footer-col-title">Product</div>
            <Link to="/">Home</Link>
            <Link to="/roles">Jobs</Link>
            <Link to="/platform">How it works</Link>
          </div>
          <div className="footer-col">
            <div className="footer-col-title">Resources</div>
            <Link to="/faq">FAQ</Link>
            <Link to="/login?mode=register">Practice Studio</Link>
            <Link to="/proctor-lab">Gaze Calibration</Link>
          </div>
          <div className="footer-col">
            <div className="footer-col-title">Account</div>
            <Link to="/login">Sign In</Link>
            <Link to="/login?mode=register">Create Account</Link>
            <Link to="/privacy">Privacy Policy</Link>
          </div>
        </div>
      </div>
      <div className="landing-inner footer-bottom">
        <span className="muted small">© 2026 Verity. All rights reserved.</span>
        <Link className="muted small" to="/privacy">Privacy Policy</Link>
      </div>
    </footer>
  );
}
