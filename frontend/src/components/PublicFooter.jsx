import { Link } from "react-router-dom";
import VerityLogo from "./Logo";

export default function PublicFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-inner landing-bar-inner">
        <Link className="brand-link" to="/">
          <VerityLogo size={22} />
          <span className="brand" style={{ fontSize: "1.08rem" }}>Verity</span>
        </Link>
        <div className="landing-footer-links">
          <Link to="/platform">Platform</Link>
          <Link to="/roles">Open Roles</Link>
          <Link to="/faq">FAQ</Link>
          <Link to="/privacy">Privacy</Link>
        </div>
      </div>
    </footer>
  );
}
