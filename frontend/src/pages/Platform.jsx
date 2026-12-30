import { useState } from "react";
import { Link } from "react-router-dom";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import { useScrollReveal } from "../utils/useScrollReveal";
import { usePageMeta } from "../utils/usePageMeta";

const WORKFLOWS = {
  candidates: [
    {
      num: "01",
      title: "Apply once with your résumé or practice freely",
      body: "Upload a résumé to save it across applications, enter a company join code, or customize a private practice round.",
    },
    {
      num: "02",
      title: "Speak naturally in a focused voice room",
      body: "Verity speaks each prompt aloud, transcribes your response, and follows up cleanly when you pause.",
    },
    {
      num: "03",
      title: "Review structured feedback on practice rounds",
      body: "Inspect correctness, clarity, depth ratings, speaking pace, and tailored suggestions across every question.",
    },
  ],
  companies: [
    {
      num: "01",
      title: "Create roles from a PDF JD in seconds",
      body: "Extract required skills, cutoffs, and round configuration automatically while generating a shareable join code.",
    },
    {
      num: "02",
      title: "Screen resumes before live AI rounds",
      body: "Set custom match thresholds so aligned candidates move straight into voice interviews with quiet gaze & tab checks.",
    },
    {
      num: "03",
      title: "Compare ranked scorecards with evidence",
      body: "Evaluate answers side-by-side against ideal benchmarks, verify claimed skills, message applicants, and export reports.",
    },
  ],
};

export default function Platform() {
  const [audience, setAudience] = useState("candidates");
  usePageMeta({
    title: "How Verity Works — Candidates & Hiring Teams",
    description:
      "See how Verity combines PDF/DOCX résumé matching, live voice AI interviews, gaze & screen proctoring, and ranked hiring scorecards.",
    path: "/platform",
  });
  useScrollReveal([audience]);

  return (
    <div className="landing-shell">
      <PublicNav />

      <main className="page-section">
        <div className="landing-inner">
          <div className="page-hero fade-in">
            <span className="kicker">Platform Architecture</span>
            <h1 className="page-title">
              Built for real <em>hiring</em> workflows.
            </h1>
            <p className="hero-lead" style={{ marginBottom: 0 }}>
              One unified system connecting automated résumé screening, adaptive voice interviewing,
              and structured team evaluation.
            </p>
          </div>

          <div className="editorial-split" style={{ paddingTop: 48 }}>
            <div className="editorial-sticky">
              <h2 className="section-title" style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)" }}>
                How Verity works
              </h2>
              <div className="underline-tabs" role="tablist">
                <button
                  type="button"
                  className={`underline-tab ${audience === "candidates" ? "active" : ""}`}
                  onClick={() => setAudience("candidates")}
                >
                  For candidates
                </button>
                <button
                  type="button"
                  className={`underline-tab ${audience === "companies" ? "active" : ""}`}
                  onClick={() => setAudience("companies")}
                >
                  For recruiters
                </button>
              </div>
              <div className="actions" style={{ marginTop: 28 }}>
                <Link className="btn" to="/login?mode=register">Get started →</Link>
                <Link className="btn ghost" to="/roles">Browse open roles</Link>
              </div>
            </div>

            <div className="steps-list">
              {WORKFLOWS[audience].map((step, idx) => (
                <div className="step-row reveal is-visible" key={`${audience}-${step.num}`}>
                  <span className="step-num">{step.num}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p className="muted">{step.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
