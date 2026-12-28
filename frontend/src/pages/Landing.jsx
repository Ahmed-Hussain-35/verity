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
  { value: "4.9", label: "", stars: 5 },
];

const STEPS = [
  {
    num: "01",
    tone: "emerald",
    title: "Select Job Profile",
    body: "Choose from our extensive library of roles or customize your own target position.",
  },
  {
    num: "02",
    tone: "sky",
    title: "Practice Mock Interview",
    body: "Engage with our AI in a realistic voice-based conversation tailored to your role.",
  },
  {
    num: "03",
    tone: "copper",
    title: "Get Actionable Feedback",
    body: "Receive instant performance analysis and tips to improve your answers.",
  },
];

const FEATURES = [
  {
    tone: "emerald",
    title: "Realistic AI Interviews",
    body: "Practice with our lifelike AI interviewer that asks relevant questions and responds to your answers naturally.",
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
    body: "Access thousands of questions curated for different industries, roles, and seniority levels.",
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
    body: "Get personalized feedback on your responses, including content, delivery, and areas for improvement.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
      </svg>
    ),
  },
  {
    tone: "violet",
    title: "Behavioral Analysis",
    body: "Receive insights on your communication skills, confidence level, and overall interview performance.",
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
    body: "Set up regular practice sessions and track your progress with our comprehensive dashboard.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    ),
  },
  {
    tone: "copper",
    title: "Time Management",
    body: "Learn to deliver concise and impactful responses within appropriate time frames.",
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
    period: "forever",
    desc: "Perfect for getting started",
    cta: "Start Free",
    to: "/login?mode=register",
    popular: false,
    items: [
      "1 AI mock interview per month",
      "Basic job roles library",
      "Standard AI feedback",
      "Limited question bank",
    ],
  },
  {
    name: "Student",
    price: "$7",
    period: "per month",
    desc: "For serious job seekers",
    cta: "Get Pro",
    to: "/login?mode=register",
    popular: true,
    items: [
      "Apply to actual Jobs",
      "5 AI mock interviews per month",
      "Full job roles library",
      "Advanced AI feedback",
      "Complete question bank",
      "Progress tracking",
    ],
  },
  {
    name: "Pro",
    price: "$13",
    period: "per month",
    desc: "For serious job seekers",
    cta: "Get Max",
    to: "/login?mode=register",
    popular: false,
    items: [
      "Apply to actual Jobs",
      "10 AI mock interviews per month",
      "Full job roles library",
      "Advanced AI feedback",
      "Complete question bank",
      "Progress tracking",
    ],
  },
  {
    name: "Enterprise",
    price: "$99",
    period: "per month",
    desc: "For large organizations",
    cta: "Contact Sales",
    href: "mailto:sales@verity.app?subject=Verity%20Enterprise",
    popular: false,
    items: [
      "50 Candidate interviews",
      "Advanced analytics & insights",
      "Custom integrations",
      "White-label solution",
      "Priority support",
      "Training & onboarding",
      "SLA guarantees",
    ],
  },
];

const TESTIMONIALS = [
  {
    name: "Priya Sharma",
    role: "Product Manager @ BharatCore Labs",
    initials: "PS",
    rating: 5,
    quote:
      "\"Verity prepared me thoroughly for the Product Manager role. The AI-driven feedback was so detailed that my responses became far more impactful and structured.\"",
  },
  {
    name: "Rohit Gupta",
    role: "Software Engineer @ InnoVista Systems",
    initials: "RG",
    rating: 4,
    quote:
      "\"The platform's data-structures and system-design questions were exactly what I faced in my campus drive, and the AI tips helped me articulate answers clearly.\"",
  },
  {
    name: "Ananya Singh",
    role: "Marketing Specialist @ UrbanPalate",
    initials: "AS",
    rating: 5,
    quote:
      "\"I used to get nervous in interviews, but Verity's realistic mock sessions completely changed my game. Practicing HR drills helped me express myself with clarity.\"",
  },
];

function StarRow({ count = 5 }) {
  return (
    <span className="hm-stars" aria-label={`${count} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <svg
          key={i}
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill={i < count ? "#f59e0b" : "none"}
          stroke="#f59e0b"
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
        {/* 1. HERO SECTION (rendered immediately visible above the fold) */}
        <section className="hm-hero">
          <div className="landing-inner hm-hero-inner">
            <div className="hm-pill">
              <span className="hm-pill-dot" aria-hidden="true" />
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
              Join thousands of professionals who switched to AI-driven preparation. Get instant feedback, confidence analysis, and curated industry questions.
            </p>

            <div className="hm-hero-ctas">
              <Link className="btn hm-btn-pill" to="/login?mode=register">
                Start For Free
              </Link>
              <Link className="btn ghost hm-btn-pill" to="/roles">
                View Job Library
              </Link>
            </div>

            {/* 4-Column Proof Bar */}
            <div className="hm-stat-bar">
              {STATS.map((s) => (
                <div key={s.label || s.value} className="hm-stat-item">
                  <div className="hm-stat-val">{s.value}</div>
                  {s.stars ? (
                    <div style={{ marginTop: 4 }}><StarRow count={s.stars} /></div>
                  ) : (
                    <div className="hm-stat-lbl">{s.label}</div>
                  )}
                </div>
              ))}
            </div>

            {/* Framed Path to Success Illustration Card */}
            <ErrorBoundary title="Hero preview">
              <div className="hm-hero-artwork-wrap">
                <div className="hm-hero-artwork-glow" aria-hidden="true" />
                <div className="hm-hero-artwork-card">
                  <img
                    src="/hero-success.svg"
                    alt="Path to success illustration showing candidate progression from interview preparation to job offer"
                    className="hm-hero-img"
                  />
                </div>
              </div>
            </ErrorBoundary>
          </div>
        </section>

        {/* 2. HOW IT WORKS + GLOSSY DEVICE WALKTHROUGH */}
        <section id="how-it-works" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal" data-reveal="">
              <span className="hm-eyebrow">SIMPLE PROCESS</span>
              <h2 className="hm-h2">
                From Setup to <span className="hm-accent">Success</span>
              </h2>
              <p className="hm-sec-sub">
                Our streamlined process ensures you spend less time configuring and more time practicing your interview skills.
              </p>
            </div>

            <div className="hm-mockup-wrap reveal" data-reveal="">
              <div className="hm-mockup-glow" aria-hidden="true" />
              <div className="hm-device-bezel">
                <ErrorBoundary title="Product Walkthrough">
                  <WalkthroughStage />
                </ErrorBoundary>
              </div>
            </div>

            <div className="hm-steps-grid">
              {STEPS.map((s) => (
                <article key={s.num} className="hm-step-card reveal" data-reveal="">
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
            <div className="hm-sec-head reveal" data-reveal="">
              <span className="hm-eyebrow">POWER PACKED</span>
              <h2 className="hm-h2">
                Everything You Need to <span className="hm-accent">Excel</span>
              </h2>
              <p className="hm-sec-sub">
                Verity combines cutting-edge AI technology with expert interview knowledge to give you the competitive edge.
              </p>
            </div>

            <div className="hm-features-grid">
              {FEATURES.map((f) => (
                <article key={f.title} className="hm-feature-card reveal" data-reveal="">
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
            <div className="hm-sec-head reveal" data-reveal="">
              <span className="hm-eyebrow">FLEXIBLE PLANS</span>
              <h2 className="hm-h2">
                Simple, <span className="hm-accent">Transparent</span> Pricing
              </h2>
              <p className="hm-sec-sub">
                Choose the plan that fits your needs. All plans include core features to help you ace your interviews.
              </p>
            </div>

            <div className="hm-pricing-grid">
              {PRICING.map((plan) => (
                <article
                  key={plan.name}
                  className={`hm-price-card reveal ${plan.popular ? "hm-price-popular" : ""}`}
                  data-reveal=""
                >
                  {plan.popular && <span className="hm-popular-pill">MOST POPULAR</span>}
                  <div className="hm-price-head">
                    <h3 className={plan.popular ? "hm-accent" : undefined}>{plan.name}</h3>
                    <p className="muted small" style={{ margin: "0 0 14px" }}>{plan.desc}</p>
                    <div className="hm-price-row">
                      <span className="hm-price-num">{plan.price}</span>
                      <span className="hm-price-period">{plan.period}</span>
                    </div>
                  </div>

                  <ul className="hm-price-list">
                    {plan.items.map((item) => (
                      <li key={item}>
                        <span className="hm-price-check" aria-hidden="true">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </span>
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
            <div className="hm-sec-head reveal" data-reveal="">
              <span className="hm-eyebrow">SUCCESS STORIES</span>
              <h2 className="hm-h2">
                Loved by <span className="hm-accent">Job Seekers</span>
              </h2>
              <p className="hm-sec-sub">
                Hear from professionals who landed their dream jobs using Verity.
              </p>
            </div>

            <div className="hm-testimonials-grid">
              {TESTIMONIALS.map((t) => (
                <article key={t.name} className="hm-testi-card reveal" data-reveal="">
                  <div className="hm-testi-top">
                    <StarRow count={t.rating} />
                    <span className="hm-testi-quote-mark" aria-hidden="true">❞</span>
                  </div>
                  <p className="hm-testi-body">{t.quote}</p>
                  <div className="hm-testi-head">
                    <div className="hm-testi-avatar" aria-hidden="true">{t.initials}</div>
                    <div>
                      <div className="hm-testi-name">{t.name}</div>
                      <div className="hm-testi-role">{t.role}</div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6. LIVE OPEN ROLES */}
        {jobs.length > 0 && (
          <section className="hm-section">
            <div className="landing-inner">
              <div className="hm-roles-header reveal" data-reveal="">
                <div>
                  <span className="hm-eyebrow" style={{ marginBottom: 10 }}>HIRING NOW</span>
                  <h2 className="hm-h2" style={{ textAlign: "left", marginBottom: 0 }}>
                    Open <span className="hm-accent">Roles</span>
                  </h2>
                </div>
                <Link className="btn ghost pill-btn small-btn" to="/roles">
                  Browse all roles →
                </Link>
              </div>

              <div className="job-grid">
                {jobs.map((j) => (
                  <Link
                    key={j._id}
                    to={`/jobs/${j.joinCode || j._id}`}
                    className="job-card-link reveal"
                    data-reveal=""
                  >
                    <div className="job-card-head">
                      <div>
                        <div className="muted small" style={{ marginBottom: 2 }}>
                          {j.company || "Hiring team"}
                        </div>
                        <h3 style={{ margin: 0 }}>{j.title}</h3>
                      </div>
                      <span className="company-monogram">
                        {(j.company || "V").slice(0, 2).toUpperCase()}
                      </span>
                    </div>

                    {j.description && <p className="job-desc">{j.description}</p>}

                    <div className="chips" style={{ margin: 0 }}>
                      {j.joinCode && <span className="chip accent">{j.joinCode}</span>}
                      {j.jobType && <span className="tag">{j.jobType}</span>}
                      {j.experience && <span className="tag">{j.experience}</span>}
                      {(j.skills || []).slice(0, 3).map((s) => (
                        <span key={s} className="tag">{s}</span>
                      ))}
                    </div>

                    <div className="job-card-foot">
                      <span>{j.location || "Remote"} · ATS {j.atsCutoff ?? 50}%+</span>
                      <span style={{ color: "var(--accent)", fontWeight: 600 }}>View role →</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 7. BOTTOM CTA */}
        <section className="hm-cta-section">
          <div className="landing-inner hm-cta-inner reveal" data-reveal="">
            <h2 className="hm-h2">
              Ready to <span className="hm-accent">Launch Your Career?</span>
            </h2>
            <p className="hm-sec-sub" style={{ maxWidth: 560, margin: "12px auto 28px" }}>
              Join thousands of successful job seekers who have transformed their interview skills with Verity. Start your journey today.
            </p>
            <Link className="btn hm-btn-pill hm-cta-btn" to="/login?mode=register">
              Get Started Free →
            </Link>
            <div className="muted small" style={{ marginTop: 14 }}>
              No credit card required · Cancel anytime · Free plan available
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
