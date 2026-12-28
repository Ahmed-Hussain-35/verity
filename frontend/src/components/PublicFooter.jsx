import { Link } from "react-router-dom";
import VerityLogo from "./Logo";

export default function PublicFooter() {
  return (
    <footer className="landing-footer hm-footer-wrap">
      <img
        src="/hero-success.svg"
        alt=""
        aria-hidden="true"
        className="hm-footer-bg"
      />
      <div className="hm-footer-scrim" aria-hidden="true" />

      <div className="landing-inner footer-grid" style={{ position: "relative", zIndex: 2 }}>
        <div className="stack" style={{ gap: 14 }}>
          <Link className="brand-link" to="/">
            <VerityLogo size={26} />
            <span className="brand" style={{ fontSize: "1.22rem" }}>Verity</span>
          </Link>
          <p className="muted small" style={{ margin: 0, maxWidth: 300, lineHeight: 1.6 }}>
            AI-powered voice interviews, résumé intelligence, and verifiable hiring scorecards for modern teams and ambitious candidates.
          </p>
          <div className="hm-social-row">
            <a
              href="https://x.com"
              target="_blank"
              rel="noreferrer"
              aria-label="Verity on X"
              className="hm-social-btn"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
            <a
              href="https://linkedin.com"
              target="_blank"
              rel="noreferrer"
              aria-label="Verity on LinkedIn"
              className="hm-social-btn"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93zM6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37z" />
              </svg>
            </a>
          </div>
        </div>

        <div className="footer-cols">
          <div className="footer-col">
            <div className="footer-col-title">Product</div>
            <Link to="/roles">Job Library</Link>
            <a href="/#features">Features</a>
            <a href="/#how-it-works">How it works</a>
            <a href="/#pricing">Pricing</a>
          </div>
          <div className="footer-col">
            <div className="footer-col-title">Support</div>
            <Link to="/faq">FAQ</Link>
            <Link to="/platform">Platform Tour</Link>
            <Link to="/proctor-lab">Gaze Calibration</Link>
            <a href="mailto:support@verity.app">Contact Support</a>
          </div>
          <div className="footer-col">
            <div className="footer-col-title">Company</div>
            <Link to="/login">Sign In</Link>
            <Link to="/login?mode=register">Get Started</Link>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/privacy">Terms of Service</Link>
          </div>
        </div>
      </div>

      <div className="landing-inner footer-bottom" style={{ position: "relative", zIndex: 2 }}>
        <span className="muted small">© 2026 Verity AI. All rights reserved.</span>
        <div className="row" style={{ gap: 18 }}>
          <Link className="muted small" to="/privacy">Privacy Policy</Link>
          <Link className="muted small" to="/privacy">Terms of Service</Link>
        </div>
      </div>
    </footer>
  );
}
