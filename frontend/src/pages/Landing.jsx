import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import VoiceMesh from "../components/VoiceMesh";
import ScoreRing from "../components/ScoreRing";

const PREVIEW_TABS = [
  { id: "voice", label: "Voice Room" },
  { id: "match", label: "Résumé Match" },
  { id: "scorecard", label: "Scorecards" },
];

export default function Landing() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState("voice");

  function openCode(e) {
    e.preventDefault();
    const clean = code.trim();
    if (!clean) return;
    navigate(`/jobs/${encodeURIComponent(clean)}`);
  }

  return (
    <div className="landing-shell">
      <PublicNav />

      <main className="hero-stage">
        <div className="landing-inner">
          <div className="hero-centered fade-in">
            <div className="kicker-row" style={{ justifyContent: "center" }}>
              <span className="kicker-line" aria-hidden="true" />
              <span className="kicker">Verity Hiring Platform</span>
              <span className="kicker-line" aria-hidden="true" />
            </div>

            <h1 className="hero-display" style={{ textAlign: "center" }}>
              Every résumé
              <br />
              has a <em>voice.</em>
            </h1>

            <p className="hero-lead" style={{ textAlign: "center", marginInline: "auto" }}>
              Structured voice AI interviews for engineering and product hiring—combining instant
              résumé screening, adaptive rounds, and ranked scorecards.
            </p>

            <div className="hero-cta-row">
              <Link className="btn" to="/login?mode=register">Get started free →</Link>
              <Link className="btn ghost" to="/roles">Browse open roles</Link>
              <form className="hero-code-pill" onSubmit={openCode}>
                <input
                  placeholder="Join code (VRT-XXXX)"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  aria-label="Job join code"
                />
                <button type="submit">Go →</button>
              </form>
            </div>
          </div>

          <section className="studio-frame fade-in" aria-label="Interactive product preview">
            <div className="studio-toolbar">
              <div className="studio-dots" aria-hidden="true">
                <span /><span /><span />
              </div>
              <div className="tab-strip" style={{ marginBottom: 0 }}>
                {PREVIEW_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`tab-btn ${preview === t.id ? "active" : ""}`}
                    onClick={() => setPreview(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <span className="kicker" style={{ opacity: 0.75 }}>Live Preview</span>
            </div>

            <div className="studio-body">
              {preview === "voice" && (
                <div className="stack" style={{ gap: 16 }}>
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <span className="chip accent">Technical Round · Question 2 of 9</span>
                    <span className="chip ok">Integrity Verified</span>
                  </div>
                  <p className="q-text" style={{ margin: 0 }}>
                    “Walk through how you reduced API p95 latency on your recent distributed cache project.”
                  </p>
                  <VoiceMesh />
                </div>
              )}

              {preview === "match" && (
                <div className="studio-match-grid">
                  <div className="studio-rings">
                    <ScoreRing value={92} max={100} label="Skill Match" size={82} />
                    <ScoreRing value={4.6} max={5} suffix="/5" label="Depth Rating" size={82} />
                  </div>
                  <div className="stack" style={{ gap: 10 }}>
                    <div className="kicker">Automated Fit Summary</div>
                    <p style={{ margin: 0 }}>
                      Strong alignment with React, Node.js, and Redis requirements. Verified production latency ownership during technical questioning.
                    </p>
                    <div className="chips" style={{ margin: 0 }}>
                      <span className="chip ok">React · Verified</span>
                      <span className="chip ok">Node.js · Verified</span>
                      <span className="chip accent">System Design · 4.7/5</span>
                    </div>
                  </div>
                </div>
              )}

              {preview === "scorecard" && (
                <div className="showcase-grid">
                  <div className="telemetry-preview">
                    <div><span>Rank #1 · Candidate Fit</span><strong>94%</strong></div>
                    <div><span>Correctness</span><strong>4.8 / 5</strong></div>
                    <div><span>Integrity Risk</span><strong>Low (0 flags)</strong></div>
                  </div>
                  <div className="telemetry-preview">
                    <div><span>Rank #2 · Candidate Fit</span><strong>86%</strong></div>
                    <div><span>Correctness</span><strong>4.3 / 5</strong></div>
                    <div><span>Integrity Risk</span><strong>Low (0 flags)</strong></div>
                  </div>
                  <div className="telemetry-preview">
                    <div><span>Practice Studio</span><strong>Unlocked</strong></div>
                    <div><span>Rounds Configurable</span><strong>HR · Tech · Behavioral</strong></div>
                    <div><span>Export Formats</span><strong>CSV · PDF Print</strong></div>
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="dest-grid">
            <Link className="dest-card" to="/platform">
              <span className="kicker">01 / Workflow</span>
              <h3>How it works →</h3>
              <p className="muted small">
                Explore candidate Practice Studio and end-to-end recruiter hiring pipelines.
              </p>
            </Link>
            <Link className="dest-card" to="/roles">
              <span className="kicker">02 / Directory</span>
              <h3>Open roles →</h3>
              <p className="muted small">
                Filter live openings or join a private company assessment using your VRT code.
              </p>
            </Link>
            <Link className="dest-card" to="/faq">
              <span className="kicker">03 / Clarity</span>
              <h3>Common questions →</h3>
              <p className="muted small">
                Review interview setup requirements, report visibility, and privacy standards.
              </p>
            </Link>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
