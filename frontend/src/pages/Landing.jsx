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
    num: "01",
    tone: "copper",
    title: "Select Job Profile",
    body: "Apply to open roles from mobile or desktop with your résumé, or customize a private practice round.",
  },
  {
    num: "02",
    tone: "sky",
    title: "Interview with AI",
    body: "Speak naturally on desktop with an adaptive AI interviewer that asks role- and résumé-specific follow-ups.",
  },
  {
    num: "03",
    tone: "emerald",
    title: "Get Actionable Feedback",
    body: "Inspect detailed scorecards covering correctness, clarity, depth, pacing, and integrity signals.",
  },
];

const FEATURES = [
  {
    tone: "copper",
    title: "Realistic AI Interviews",
    body: "Speak naturally with an AI interviewer that listens, adapts follow-ups to your response, and advances automatically.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
        <rect x="2" y="6" width="14" height="12" rx="2" />
      </svg>
    ),
  },
  {
    tone: "sky",
    title: "Industry-Specific Questions",
    body: "Prompts tailored to the job description, required stack, experience level, and projects inside your résumé.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="2" />
      </svg>
    ),
  },
  {
    tone: "amber",
    title: "Instant AI Feedback",
    body: "Receive per-question correctness, clarity, depth, and confidence scores alongside targeted suggestions.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
      </svg>
    ),
  },
  {
    tone: "violet",
    title: "Semantic Résumé Screening",
    body: "Extract candidate skills automatically, compute ATS match cutoffs, and cross-check claimed skills in the room.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    tone: "rose",
    title: "Fullscreen Integrity Guard",
    body: "Desktop webcam gaze calibration, device detection, and fullscreen lockdown keep live company rounds fair.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    tone: "emerald",
    title: "Ranked Scorecards & Export",
    body: "Shortlist candidates, compare answers against benchmarks, send custom emails, and export PDF or CSV reports.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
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
    <div className="landing-shell hm-shell">
      <div className="ambient-backdrop" aria-hidden="true">
        <div className="ambient-orb orb-tr" />
        <div className="ambient-orb orb-bl" />
        <div className="ambient-orb orb-mr" />
        <div className="ambient-grid" />
      </div>

      <PublicNav />

      <main className="hm-main">
        {/* 1. HERO SECTION */}
        <section className="hm-hero">
          <div className="landing-inner hm-hero-inner fade-in">
            <div className="hm-pill">
              <span className="hm-pill-dot" />
              New Generation Interviewing
            </div>

            <h1 className="hm-h1">
              Master Your Interview
              <br />
              <span className="hm-highlight-wrap">
                <span className="hm-highlight-bar" aria-hidden="true" />
                <span className="hm-highlight-text">Before It Happens</span>
              </span>
            </h1>

            <p className="hm-hero-sub">
              Prepare for any role with personalized AI voice interviews, instant résumé screening, and structured scorecards tailored to your industry.
            </p>

            <div className="hm-hero-ctas">
              <Link className="btn hm-btn-pill" to="/login?mode=register">
                Start For Free
              </Link>
              <Link className="btn ghost hm-btn-pill" to="/roles">
                View Job Library
              </Link>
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

            <div className="hm-stat-bar">
              <div>
                <div className="hm-stat-val">3 Rounds</div>
                <div className="hm-stat-lbl">HR · TECH · BEHAVIOR</div>
              </div>
              <div>
                <div className="hm-stat-val">ATS Gate</div>
                <div className="hm-stat-lbl">RÉSUMÉ SCREENING</div>
              </div>
              <div>
                <div className="hm-stat-val">Fullscreen</div>
                <div className="hm-stat-lbl">PROCTORING LOCK</div>
              </div>
              <div>
                <div className="hm-stat-val">Instant</div>
                <div className="hm-stat-lbl">VOICE + SCORECARDS</div>
              </div>
            </div>

            {/* Hero Stage Card peeking right below the fold like HireMentis's framed artwork */}
            <div className="hm-hero-artwork-wrap reveal" data-reveal>
              <div className="hm-hero-artwork-glow" aria-hidden="true" />
              <div className="hm-hero-artwork-card">
                <svg viewBox="0 0 960 400" className="hm-path-svg" role="img" aria-label="Three-stage Verity hiring journey">
                  <defs>
                    <linearGradient id="pathCopper" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#ffad76" stopOpacity="0.35" />
                      <stop offset="55%" stopColor="#ffad76" />
                      <stop offset="100%" stopColor="#10b981" />
                    </linearGradient>
                    <linearGradient id="cardSurf" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1f2026" />
                      <stop offset="100%" stopColor="#131418" />
                    </linearGradient>
                  </defs>

                  <path
                    d="M 80 330 C 210 330, 230 245, 360 245 C 490 245, 510 155, 640 155 C 760 155, 790 85, 880 85"
                    fill="none"
                    stroke="url(#pathCopper)"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 80 330 C 210 330, 230 245, 360 245 C 490 245, 510 155, 640 155 C 760 155, 790 85, 880 85"
                    fill="none"
                    stroke="rgba(255,173,118,0.18)"
                    strokeWidth="16"
                    strokeLinecap="round"
                  />

                  <g transform="translate(120, 210)">
                    <rect width="200" height="106" rx="16" fill="url(#cardSurf)" stroke="rgba(255,255,255,0.13)" />
                    <rect x="18" y="18" width="32" height="32" rx="9" fill="rgba(255,173,118,0.16)" />
                    <text x="34" y="39" textAnchor="middle" fill="#ffc298" fontSize="13" fontWeight="700">01</text>
                    <text x="18" y="72" fill="#f6f3ec" fontSize="15" fontWeight="600">Apply &amp; Screen</text>
                    <text x="18" y="91" fill="#8e8f97" fontSize="12">Instant skill matching</text>
                  </g>

                  <g transform="translate(380, 128)">
                    <rect width="210" height="106" rx="16" fill="url(#cardSurf)" stroke="rgba(255,173,118,0.35)" />
                    <rect x="18" y="18" width="32" height="32" rx="9" fill="rgba(96,165,250,0.18)" />
                    <text x="34" y="39" textAnchor="middle" fill="#93c5fd" fontSize="13" fontWeight="700">02</text>
                    <text x="18" y="72" fill="#f6f3ec" fontSize="15" fontWeight="600">Voice AI Room</text>
                    <text x="18" y="91" fill="#8e8f97" fontSize="12">Adaptive follow-ups</text>
                  </g>

                  <g transform="translate(650, 48)">
                    <rect width="210" height="106" rx="16" fill="url(#cardSurf)" stroke="rgba(16,185,129,0.4)" />
                    <rect x="18" y="18" width="32" height="32" rx="9" fill="rgba(16,185,129,0.18)" />
                    <text x="34" y="39" textAnchor="middle" fill="#6ee7b7" fontSize="13" fontWeight="700">03</text>
                    <text x="18" y="72" fill="#f6f3ec" fontSize="15" fontWeight="600">Ranked Scorecard</text>
                    <text x="18" y="91" fill="#8e8f97" fontSize="12">Shortlist with evidence</text>
                  </g>
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* 2. HOW IT WORKS SECTION */}
        <section id="how-it-works" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal" data-reveal>
              <span className="hm-eyebrow">SIMPLE PROCESS</span>
              <h2 className="hm-h2">
                From Setup to <span className="hm-accent">Success</span>
              </h2>
              <p className="hm-sec-sub">
                Our streamlined workflow ensures you spend less time configuring and more time practicing or evaluating top talent.
              </p>
            </div>

            <div className="hm-mockup-wrap reveal" data-reveal>
              <div className="hm-mockup-glow" aria-hidden="true" />
              <section className="studio-frame" aria-label="Interactive product preview">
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
                        <span className="chip ok">Fullscreen Active</span>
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
            </div>

            <div className="hm-steps-grid">
              {STEPS.map((s, idx) => (
                <div className="hm-step-card reveal" data-reveal data-delay={idx * 70} key={s.num}>
                  <div className={`hm-step-num tone-${s.tone}`}>{s.num}</div>
                  <h3>{s.title}</h3>
                  <p className="muted" style={{ margin: 0 }}>{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. FEATURES SECTION */}
        <section id="features" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal" data-reveal>
              <span className="hm-eyebrow">POWER PACKED</span>
              <h2 className="hm-h2">
                Everything You Need to <span className="hm-accent">Excel</span>
              </h2>
              <p className="hm-sec-sub">
                Verity combines adaptive voice interviewing with structured hiring workflows to give candidates and teams a clear edge.
              </p>
            </div>

            <div className="hm-features-grid">
              {FEATURES.map((f, idx) => (
                <div className="hm-feature-card reveal" data-reveal data-delay={(idx % 3) * 65} key={f.title}>
                  <div className={`hm-feature-icon tone-solid-${f.tone}`}>{f.icon}</div>
                  <h3>{f.title}</h3>
                  <p className="muted" style={{ margin: 0 }}>{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. REAL OPEN ROLES PREVIEW (Live data) */}
        {jobs.length > 0 && (
          <section className="hm-section">
            <div className="landing-inner">
              <div className="hm-sec-head reveal" data-reveal>
                <span className="hm-eyebrow">LIVE OPPORTUNITIES</span>
                <h2 className="hm-h2">
                  Explore <span className="hm-accent">Open Roles</span>
                </h2>
                <p className="hm-sec-sub">
                  Apply directly from mobile or desktop, then complete your proctored interview on desktop when eligible.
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
              <div style={{ textAlign: "center", marginTop: 28 }}>
                <Link className="btn ghost hm-btn-pill" to="/roles">View All Open Roles →</Link>
              </div>
            </div>
          </section>
        )}

        {/* 5. BOTTOM CTA SECTION */}
        <section className="hm-cta-section reveal" data-reveal>
          <div className="landing-inner hm-cta-inner">
            <h2 className="hm-h2" style={{ marginBottom: 18 }}>
              Ready to <span className="hm-accent">Launch Your Career?</span>
            </h2>
            <p className="hm-sec-sub" style={{ marginBottom: 34 }}>
              Practice with Verity AI or evaluate candidates with confidence. Create your free account and start in seconds.
            </p>
            <Link className="btn hm-btn-pill hm-cta-btn" to="/login?mode=register">
              Get Started Free →
            </Link>
            <div className="muted small" style={{ marginTop: 22 }}>
              Free tier included · Practice anytime · Desktop proctored rounds
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
