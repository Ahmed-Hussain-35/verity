import PublicNav from "./components/PublicNav";
import PublicFooter from "./components/PublicFooter";
import { usePageMeta } from "./utils/usePageMeta";

export default function Privacy() {
  const contact = import.meta.env.VITE_CONTACT_EMAIL || "support@verity-hiring.app";
  usePageMeta({
    title: "Privacy Policy — Verity",
    description: "Learn how Verity handles account details, resumes, interview recordings, and integrity snapshots.",
    path: "/privacy",
  });
  return (
    <div className="landing-shell">
      <PublicNav />

      <main className="page-section">
        <div className="landing-inner" style={{ maxWidth: 820 }}>
          <div className="page-hero fade-in" style={{ marginBottom: 32 }}>
            <span className="kicker">Legal &amp; Trust</span>
            <h1 className="page-title" style={{ marginTop: 10 }}>Privacy Policy</h1>
            <p className="muted small">Last updated: December 2026</p>
          </div>

          <div className="card stack" style={{ lineHeight: 1.75 }}>
            <p style={{ marginTop: 0 }}>
              Verity is an AI hiring and interview platform. This page explains what data is collected and how it is used.
            </p>

            <h2 style={{ fontSize: "1.2rem", margin: "8px 0 0" }}>Information we collect</h2>
            <ul className="rules">
              <li><b>Account details:</b> your name and email address. If you sign in with Google, we also receive your Google profile picture. We never receive your Google password.</li>
              <li><b>Password:</b> if you register with email, your password is stored only as a secure hash.</li>
              <li><b>Interview data:</b> the questions you are asked, your typed or spoken answers, scores, and feedback.</li>
              <li><b>Integrity data:</b> during proctored sessions, camera, microphone, and tab activity signals are evaluated with your permission to produce an integrity report.</li>
            </ul>

            <h2 style={{ fontSize: "1.2rem", margin: "8px 0 0" }}>How we use it</h2>
            <ul className="rules">
              <li>To authenticate your account and keep your workspace secure.</li>
              <li>To match resumes against roles, conduct voice interviews, and generate structured reports.</li>
              <li>We do not sell your data or use it for advertising.</li>
            </ul>

            <h2 style={{ fontSize: "1.2rem", margin: "8px 0 0" }}>Services that process your data</h2>
            <p className="muted" style={{ margin: 0 }}>
              Verity uses encrypted cloud hosting, database storage, and AI evaluation services to authenticate users, generate interview prompts, and score responses.
            </p>

            <h2 style={{ fontSize: "1.2rem", margin: "8px 0 0" }}>Retention, AI transparency &amp; deletion</h2>
            <p className="muted" style={{ margin: 0 }}>
              Practice reports belong to your account. When you apply to a company role, your application and scorecard are shared with that hiring team. Automated retention purges completed interview snapshots and rejected resume attachments after 90 days. Automated résumé matching assists recruiters with skill coverage metrics and never prevents you from exporting or permanently deleting all personal records anytime from Profile (or contacting <a href={`mailto:${contact}`}>{contact}</a>).
            </p>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
