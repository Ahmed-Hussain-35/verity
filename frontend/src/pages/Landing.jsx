import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import WalkthroughStage from "../components/WalkthroughStage";
import ErrorBoundary from "../components/ErrorBoundary";
import { useScrollReveal } from "../utils/useScrollReveal";

const STATS = [
  { value: "98%", label: "Success Rate" },
  { value: "50k+", label: "Active Users" },
  { value: "200+", label: "Companies" },
  { value: "4.9", label: "User Rating", stars: 5 },
];

const STEPS = [
  {
    num: "01",
    tone: "copper",
    title: "Select Job Profile",
    body: "Choose from software, product, marketing, or finance roles — or enter a recruiter invite code from any device.",
  },
  {
    num: "02",
    tone: "sky",
    title: "Practice Mock Interview",
    body: "Engage in a realistic desktop voice or video interview where our AI listens and dynamically responds to your answers.",
  },
  {
    num: "03",
    tone: "emerald",
    title: "Get Actionable Feedback",
    body: "Review structured scorecards breaking down correctness, clarity, pacing, résumé fit, and proctored integrity.",
  },
];

const FEATURES = [
  {
    tone: "copper",
    title: "Realistic AI Interviews",
    body: "Experience dynamic audio-video interviews that adapt seamlessly to your responses in real time.",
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
    body: "Prompts tailored to your target role, required stack, experience level, and projects extracted from your résumé.",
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
    body: "Receive comprehensive reports grading technical accuracy, vocabulary clarity, and structured depth within seconds.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
      </svg>
    ),
  },
  {
    tone: "violet",
    title: "Behavioral Analysis",
    body: "Analyze confidence markers, pacing, filler-word cadence, and camera eye-contact calibration for executive presence.",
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
    title: "Interview Scheduling",
    body: "Practice on demand at 2 AM or invite applicants with one shareable link and instant fullscreen verification.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    ),
  },
  {
    tone: "emerald",
    title: "Time Management",
    body: "Learn to pace concise 90-second answers automatically so you never run long or miss key architectural points.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
  },
];

const PRICING = [
  {
    name: "Free",
    price: "$0",
    period: "/forever",
    desc: "Everything you need to test realistic AI interviews.",
    cta: "Start Free",
    to: "/login?mode=register",
    popular: false,
    items: [
      "3 mock interviews / month",
      "Basic performance metrics",
      "Standard HR & behavioral tracks",
      "Community support",
    ],
  },
  {
    name: "Student",
    price: "$7",
    period: "/mo",
    desc: "Built for active job seekers and campus placements.",
    cta: "Get Student",
    to: "/login?mode=register",
    popular: true,
    items: [
      "15 mock interviews / month",
      "Detailed speech & pacing analytics",
      "Résumé skill extraction & match",
      "Priority email support",
    ],
  },
  {
    name: "Pro",
    price: "$13",
    period: "/mo",
    desc: "Unlimited prep with full integrity & custom prompts.",
    cta: "Go Pro",
    to: "/login?mode=register",
    popular: false,
    items: [
      "Unlimited mock interviews",
      "Full video, gaze & posture analysis",
      "Custom role & round selection",
      "Company-specific prep packs",
    ],
  },
  {
    name: "Enterprise",
    price: "$99",
    period: "/mo",
    desc: "End-to-end AI screening for recruiting teams.",
    cta: "Contact Sales",
    href: "mailto:sales@verity.app?subject=Verity%20Enterprise",
    popular: false,
    items: [
      "Unlimited candidate invites",
      "Live status & proctored snapshots",
      "Custom rubrics & ATS screening",
      "24/7 dedicated team support",
    ],
  },
];

const TESTIMONIALS = [
  {
    name: "Priya Sharma",
    role: "Final Year CSE · Placed at TechCorp",
    initials: "PS",
    rating: 5,
    quote:
      "I always froze when asked system design questions. After 8 voice rounds on Verity, I walked into my final interview completely calm and nailed the architecture round.",
  },
  {
    name: "Rohit Gupta",
    role: "MBA Graduate · Product Role",
    initials: "RG",
    rating: 4,
    quote:
      "The behavioral scorecard highlighted filler words and rushed explanations I never noticed myself. Tuning my pacing bumped my callback rate immediately.",
  },
  {
    name: "Ananya Singh",
    role: "Frontend Engineer · 2 YOE",
    initials: "AS",
    rating: 5,
    quote:
      "Every mock felt shockingly real. Uploading my résumé and hearing tailored follow-up questions about my actual React projects made all the difference.",
  },
];

function StarRow({ count = 5 }) {
  return (
    <span className="hm-stars" aria-label={`${count} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <svg
          key={i}
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill={i < count ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="2"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      ))}
    </span>
  );
}

export default function Landing() {
  const [jobs, setJobs] = useState([]);

  useEffect(() => {
    api("/api/jobs/public")
      .then((d) => setJobs(Array.isArray(d) ? d.slice(0, 3) : []))
      .catch(() => setJobs([]));
  }, []);

  useScrollReveal([jobs.length]);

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
          <div className="landing-inner hm-hero-inner">
            <div className="hm-pill reveal">
              <span className="hm-pill-dot" aria-hidden="true" />
              New Generation Interviewing
            </div>

            <h1 className="hm-h1 reveal">
              Master Your Interview
              <br />
              <span className="hm-highlight-wrap">
                <span className="hm-highlight-bar" aria-hidden="true" />
                <span className="hm-highlight-text">Before It Happens</span>
              </span>
            </h1>

            <p className="hm-hero-sub reveal">
              Practice with AI interviews tailored to your dream role, upload your résumé for instant semantic matching, and turn company screening rounds into confident job offers.
            </p>

            <div className="hm-hero-ctas reveal">
              <Link className="btn hm-btn-pill" to="/login?mode=register">
                Start For Free
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </Link>
              <Link className="btn ghost hm-btn-pill" to="/roles">
                View Job Library
              </Link>
            </div>

            {/* 4-Column Proof Bar */}
            <div className="hm-stat-bar reveal">
              {STATS.map((s) => (
                <div key={s.label} className="hm-stat-item">
                  <div className="hm-stat-val hm-stat-val-row">
                    <span>{s.value}</span>
                    {s.stars && <StarRow count={s.stars} />}
                  </div>
                  <div className="hm-stat-lbl">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Framed Hero Artwork Card */}
            <ErrorBoundary title="Hero preview">
              <div className="hm-hero-artwork-wrap reveal">
                <div className="hm-hero-artwork-glow" aria-hidden="true" />
                <div className="hm-hero-artwork-card">
                  <img
                    src="/hero-success.svg"
                    alt="Verity AI Voice Interview room with live iris proctoring, 94% ATS résumé fit, and hire readiness score"
                    className="hm-hero-img"
                  />
                </div>
              </div>
            </ErrorBoundary>
          </div>
        </section>

        {/* 2. HOW IT WORKS + AUTO-PLAYING WALKTHROUGH */}
        <section id="how-it-works" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal">
              <span className="hm-eyebrow">SIMPLE PROCESS</span>
              <h2 className="hm-h2">From Setup to Success</h2>
              <p className="hm-sec-sub">
                Get interview-ready in minutes with three streamlined steps.
              </p>
            </div>

            <div className="hm-mockup-wrap reveal">
              <div className="hm-mockup-glow" aria-hidden="true" />
              <ErrorBoundary title="Product Walkthrough">
                <WalkthroughStage />
              </ErrorBoundary>
            </div>

            <div className="hm-steps-grid">
              {STEPS.map((s) => (
                <article key={s.num} className="hm-step-card reveal">
                  <div className={`hm-step-num tone-${s.tone}`}>{s.num}</div>
                  <h3>{s.title}</h3>
                  <p className="muted" style={{ margin: 0, lineHeight: 1.65 }}>{s.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. FEATURES SECTION */}
        <section id="features" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal">
              <span className="hm-eyebrow">POWER PACKED</span>
              <h2 className="hm-h2">Everything You Need to Excel</h2>
              <p className="hm-sec-sub">
                Engineered for real-world hiring workflows — adaptive AI voice interviews, instant ATS résumé analysis, and fullscreen integrity protection.
              </p>
            </div>

            <div className="hm-features-grid">
              {FEATURES.map((f) => (
                <article key={f.title} className="hm-feature-card reveal">
                  <div className={`hm-feature-icon tone-solid-${f.tone}`}>{f.icon}</div>
                  <h3>{f.title}</h3>
                  <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>{f.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. PRICING SECTION */}
        <section id="pricing" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal">
              <span className="hm-eyebrow">FLEXIBLE PLANS</span>
              <h2 className="hm-h2">Simple, Transparent Pricing</h2>
              <p className="hm-sec-sub">
                Start preparing or hiring for free, and upgrade only when your team is ready to scale.
              </p>
            </div>

            <div className="hm-pricing-grid">
              {PRICING.map((plan) => (
                <article
                  key={plan.name}
                  className={`hm-price-card reveal ${plan.popular ? "hm-price-popular" : ""}`}
                >
                  {plan.popular && <span className="hm-popular-pill">MOST POPULAR</span>}
                  <div className="hm-price-head">
                    <h3>{plan.name}</h3>
                    <div className="hm-price-row">
                      <span className="hm-price-num">{plan.price}</span>
                      <span className="hm-price-period">{plan.period}</span>
                    </div>
                    <p className="muted small" style={{ margin: 0 }}>{plan.desc}</p>
                  </div>

                  <ul className="hm-price-list">
                    {plan.items.map((item) => (
                      <li key={item}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  {plan.href ? (
                    <a href={plan.href} className={`btn pill-btn ${plan.popular ? "" : "ghost"}`} style={{ width: "100%", justifyContent: "center" }}>
                      {plan.cta}
                    </a>
                  ) : (
                    <Link to={plan.to} className={`btn pill-btn ${plan.popular ? "" : "ghost"}`} style={{ width: "100%", justifyContent: "center" }}>
                      {plan.cta}
                    </Link>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. TESTIMONIALS SECTION */}
        <section id="testimonials" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal">
              <span className="hm-eyebrow">SUCCESS STORIES</span>
              <h2 className="hm-h2">Loved by Job Seekers</h2>
              <p className="hm-sec-sub">
                Real outcomes from candidates who turned preparation into confident offers.
              </p>
            </div>

            <div className="hm-testimonials-grid">
              {TESTIMONIALS.map((t) => (
                <article key={t.name} className="hm-testi-card reveal">
                  <span className="hm-testi-quote-mark" aria-hidden="true">“</span>
                  <div className="hm-testi-head">
                    <div className="hm-testi-avatar" aria-hidden="true">{t.initials}</div>
                    <div>
                      <div className="hm-testi-name">{t.name}</div>
                      <div className="hm-testi-role">{t.role}</div>
                      <StarRow count={t.rating} />
                    </div>
                  </div>
                  <p className="hm-testi-body">{t.quote}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6. LIVE OPEN ROLES */}
        {jobs.length > 0 && (
          <section className="hm-section">
            <div className="landing-inner">
              <div className="hm-roles-header reveal">
                <div>
                  <span className="hm-eyebrow">HIRING NOW</span>
                  <h2 className="hm-h2" style={{ textAlign: "left" }}>Open Roles</h2>
                </div>
                <Link className="btn ghost pill-btn small-btn" to="/roles">
                  Browse all roles →
                </Link>
              </div>

              <div className="jobs-grid-landing">
                {jobs.map((j) => (
                  <Link key={j._id} to={`/jobs/${j.joinCode || j._id}`} className="card landing-job-card reveal">
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div>
                        <span className="kicker">{j.company || "Hiring team"}</span>
                        <h3 style={{ marginTop: 4 }}>{j.title}</h3>
                      </div>
                      <span className="chip">{j.joinCode || j.experienceLevel}</span>
                    </div>
                    <p className="muted small" style={{ margin: "10px 0 14px" }}>
                      {j.location ? `${j.location} · ` : ""}{j.workMode || "Remote"} · Minimum ATS {j.atsCutoff ?? 50}%
                    </p>
                    <div className="skills">
                      {(j.requiredSkills || []).slice(0, 4).map((s) => (
                        <span key={s} className="tag">{s}</span>
                      ))}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 7. BOTTOM CTA */}
        <section className="hm-cta-section">
          <div className="landing-inner hm-cta-inner reveal">
            <h2 className="hm-h2">Ready to Launch Your Career?</h2>
            <p className="hm-sec-sub" style={{ maxWidth: 560, margin: "12px auto 28px" }}>
              Join thousands of candidates practicing smarter and hiring teams running fairer AI-first screens.
            </p>
            <Link className="btn hm-btn-pill hm-cta-btn" to="/login?mode=register">
              Get Started Free →
            </Link>
            <div className="muted small" style={{ marginTop: 14 }}>
              No credit card required · Free tier forever · Instant voice &amp; ATS setup
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
