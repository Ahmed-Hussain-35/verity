import { Link } from "react-router-dom";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import { useScrollReveal } from "../utils/useScrollReveal";
import { usePageMeta } from "../utils/usePageMeta";

const FAQ_ITEMS = [
  {
    q: "Can I practice without applying for a job?",
    a: "Yes. Sign in as a candidate and open Practice Studio to run solo voice or typed interviews across any combination of HR, Technical, or Behavioral rounds with full feedback afterwards.",
  },
  {
    q: "What do I need for a live interview?",
    a: "A modern desktop browser with a working microphone and webcam. You can verify both in the pre-interview lobby or run gaze calibration ahead of time.",
  },
  {
    q: "How is integrity monitored?",
    a: "Camera, gaze, and tab-switch checks run automatically during live company interviews to help keep assessments fair.",
  },
  {
    q: "Who sees interview evaluation reports?",
    a: "Practice interviews unlock full feedback immediately for you. Real job application scorecards—including benchmark answers and integrity signals—are shared with the hiring team.",
  },
];

export default function FaqPage() {
  useScrollReveal();
  usePageMeta({
    title: "FAQ — Verity AI Hiring & Proctoring",
    description:
      "Answers about free AI interview practice, proctored live hiring rounds, webcam/screen checks, and candidate evaluation reports.",
    path: "/faq",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  });
  return (
    <div className="landing-shell">
      <PublicNav />

      <main className="page-section">
        <div className="landing-inner">
          <div className="editorial-split">
            <div>
              <span className="kicker">Support &amp; Clarity</span>
              <h1 className="page-title" style={{ marginTop: 12 }}>
                Common <em>questions.</em>
              </h1>
              <p className="muted" style={{ maxWidth: 380 }}>
                Everything candidates and hiring teams ask before starting their first session.
              </p>
              <div style={{ marginTop: 24 }}>
                <Link className="btn ghost small-btn" to="/privacy">Read Privacy Policy →</Link>
              </div>
            </div>

            <div className="faq-list">
              {FAQ_ITEMS.map((item) => (
                <details className="faq-item" key={item.q}>
                  <summary>
                    <span>{item.q}</span>
                    <span className="faq-plus" aria-hidden="true">+</span>
                  </summary>
                  <p className="muted">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
