import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import VoiceMesh from "../components/VoiceMesh";
import ScoreRing from "../components/ScoreRing";
import { useScrollReveal } from "../utils/useScrollReveal";

const PREVIEW_TABS = [
  { id: "voice", label: "Voice Room" },
  { id: "match", label: "Résumé Match" },
  { id: "scorecard", label: "Scorecards" },
];

const STEPS = [
  {
    num: "1",
    title: "Select Your Role or Practice",
    body: "Apply to open roles from your phone or laptop, or configure a custom practice session across HR, technical, and behavioral tracks.",
  },
  {
    num: "2",
    title: "Interview with Adaptive AI",
    body: "Speak naturally in a desktop voice room where prompts adapt to your résumé and responses in real time.",
  },
  {
    num: "3",
    title: "Get Detailed Feedback",
    body: "Inspect correctness, clarity, depth scores, speaking pace, and structured scorecards right after completion.",
  },
];

const FEATURES = [
  {
    icon: "AI",
    title: "Realistic AI Interviews",
    body: "Natural voice prompts that listen, adapt to your thinking, and advance smoothly when you pause.",
  },
  {
    icon: "JD",
    title: "Role-Specific Questions",
    body: "Tailored questions generated directly from job descriptions, required skills, and your résumé projects.",
  },
  {
    icon: "99",
    title: "Instant AI Evaluation",
    body: "Structured scoring across correctness, clarity, depth, confidence, and missed talking points.",
  },
  {
    icon: "CV",
    title: "Semantic Résumé Match",
    body: "Automatic skill extraction and match percentages highlight alignment before entering the live room.",
  },
  {
    icon: "FX",
    title: "Fullscreen Integrity Guard",
    body: "Desktop fullscreen lockdown, gaze tracking, and escape-attempt logging keep company rounds fair.",
  },
  {
    icon: "EX",
    title: "Exportable Scorecards",
    body: "Review ranked applicants, compare answers side-by-side, send emails, and export CSV or PDF reports.",
  },
];

export default function Landing() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState("voice");
  const [jobs, setJobs] = useState([]);

  useEffect(() => {
    api("/api/jobs/public").then((d) => setJobs((d || []).slice(0, 3))).catch(() => {});
  }, []);

  useScrollReveal([jobs.length]);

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
          {/* 1. Centered Hero matching intro.mp4 */}
          <div className="hero-centered fade-in">
            <div className="hero-pill">Practice. Improve. Hire.</div>

            <h1 className="hero-display" style={{ textAlign: "center" }}>
              Ace Your Next Interview with
              <br />
              <em>AI Precision.</em>
            </h1>

            <p className="hero-lead" style={{ textAlign: "center", marginInline: "auto" }}>
              Prepare for your next role or screen candidates with realistic voice interviews, instant résumé matching, and structured feedback.
            </p>

            <div className="hero-cta-row">
              <Link className="btn" to="/login?mode=register">Start Practicing Free</Link>
              <Link className="btn ghost" to="/roles">Browse Open Roles</Link>
            </div>

            <div className="hero-proof-row">
              <div className="proof-avatars" aria-hidden="true">
                <span>HR</span><span>TC</span><span>BH</span><span>AI</span>
              </div>
              <span className="muted small">HR · Technical · Behavioral · Recruiter Scorecards</span>
            </div>

            <form className="hero-code-center" onSubmit={openCode}>
              <div className="hero-code-pill">
                <input
                  placeholder="Have a job join code? (VRT-XXXX)"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  aria-label="Job join code"
                />
                <button type="submit">Open →</button>
              </div>
            </form>
          </div>

          {/* 2. How Verity Works + Central Browser Mockup + 3 Numbered Step Cards */}
          <section className="home-band">
            <div className="home-band-center reveal" data-reveal>
              <h2 className="section-title">How Verity Works</h2>
              <p className="muted section-sub-center">
                A structured pipeline built for candidates preparing solo and hiring teams running live evaluations.
              </p>
            </div>

            <section className="studio-frame reveal" data-reveal aria-label="Interactive product preview">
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
                <span className="kicker" style={{ opacity: 0.75 }}>verity.app</span>
              </div>

              <div className="studio-body">
                {preview === "voice" && (
                  <div className="stack" style={{ gap: 16 }}>
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                      <span className="chip accent">Technical Round · Question 2 of 9</span>
                      <span className="chip ok">Fullscreen Verified</span>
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
              {STEPS.map((s, idx) => (
                <div className="step-badge-card reveal" data-reveal data-delay={idx * 65} key={s.num}>
                  <span className="step-num-box">{s.num}</span>
                  <h3>{s.title}</h3>
                  <p className="muted small" style={{ margin: 0 }}>{s.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Packed With Powerful Features 3x2 Grid */}
          <section id="features" className="home-band">
            <div className="home-band-center reveal" data-reveal>
              <h2 className="section-title">
                Packed With <em className="accent-serif">Powerful Features</em>
              </h2>
              <p className="muted section-sub-center">
                Everything candidates and hiring teams need—from résumé parsing to ranked evaluation scorecards.
              </p>
            </div>
            <div className="features-grid">
              {FEATURES.map((f, idx) => (
                <div className="feature-icon-card reveal" data-reveal data-delay={(idx % 3) * 60} key={f.title}>
                  <span className="feature-icon-box">{f.icon}</span>
                  <h3>{f.title}</h3>
                  <p className="muted small" style={{ margin: 0 }}>{f.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Featured Open Jobs Preview (real live data) */}
          {jobs.length > 0 && (
            <section className="home-band">
              <div className="home-band-center reveal" data-reveal>
                <h2 className="section-title">Available Roles</h2>
                <p className="muted section-sub-center">
                  Apply directly from mobile or desktop, then interview seamlessly when eligible.
                </p>
              </div>
              <div className="job-grid">
                {jobs.map((job) => (
                  <Link className="job-card-link" to={`/jobs/${job._id}`} key={job._id}>
                    <div className="job-card-head">
                      <div>
                        <h3 style={{ margin: 0 }}>{job.title}</h3>
                        <div className="muted small">{job.company}</div>
                      </div>
                      <span className="company-monogram">
                        {(job.company || "V").slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                    <p className="job-desc">{job.description}</p>
                    <div className="chips" style={{ margin: 0 }}>
                      <span className="tag">{job.jobType}</span>
                      <span className="tag">{job.experience}</span>
                      {(job.skills || []).slice(0, 2).map((s) => (
                        <span className="tag" key={s}>{s}</span>
                      ))}
                    </div>
                    <div className="job-card-foot">
                      <span>{job.location}</span>
                      <span>View role →</span>
                    </div>
                  </Link>
                ))}
              </div>
              <div style={{ textAlign: "center", marginTop: 22 }}>
                <Link className="btn ghost" to="/roles">Explore all open roles →</Link>
              </div>
            </section>
          )}

          {/* 5. Bottom Centered CTA Band */}
          <section className="cta-banner-center reveal" data-reveal>
            <h2 className="section-title">
              Ready to <em className="accent-serif">Ace Your Next Interview?</em>
            </h2>
            <p className="muted" style={{ margin: 0, maxWidth: 520 }}>
              Start practicing privately or apply to open roles in minutes.
            </p>
            <div className="actions" style={{ justifyContent: "center" }}>
              <Link className="btn" to="/login?mode=register">Get Started Free →</Link>
              <Link className="btn ghost" to="/platform">How it works</Link>
            </div>
          </section>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
