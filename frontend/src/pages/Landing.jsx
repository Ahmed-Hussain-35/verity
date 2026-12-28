import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import PublicNav from "../components/PublicNav";
import PublicFooter from "../components/PublicFooter";
import HeroPathIllustration from "../components/HeroPathIllustration";
import WalkthroughStage from "../components/WalkthroughStage";
import ErrorBoundary from "../components/ErrorBoundary";
import { useScrollReveal } from "../utils/useScrollReveal";

const MARQUEE_ROW_1 = [
  "ATS Résumé Parsing",
  "React & TypeScript",
  "Node.js & Distributed Systems",
  "Fullscreen Integrity Guard",
  "Python & FastAPI",
  "Product Management",
  "Behavioral STAR Rounds",
  "Cloud Architecture",
];

const MARQUEE_ROW_2 = [
  "Voice AI Turn-Taking",
  "VRT Invite Codes",
  "Live Candidate Snapshots",
  "Iris Gaze Calibration",
  "Ranked CSV & PDF Export",
  "System Design Prompts",
  "Custom Recruiter Emails",
  "Practice Studio",
];

function CountUpStat({ raw }) {
  const [display, setDisplay] = useState(raw);
  const startedRef = useRef(false);
  const nodeRef = useRef(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    const match = /^(\d+(?:\.\d+)?)(.*)$/.exec(String(raw));
    if (!match) return;
    const target = parseFloat(match[1]);
    const suffix = match[2] || "";
    const decimals = match[1].includes(".") ? 1 : 0;

    let raf = 0;
    const run = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      const start = performance.now();
      const dur = 950;
      const step = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        const val = target * eased;
        setDisplay(`${decimals ? val.toFixed(1) : Math.round(val)}${suffix}`);
        if (t < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    const obs =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(([e]) => {
            if (e?.isIntersecting) {
              run();
              obs.disconnect();
            }
          }, { threshold: 0.2 })
        : null;
    if (nodeRef.current && obs) obs.observe(nodeRef.current);
    else run();

    return () => {
      cancelAnimationFrame(raf);
      obs?.disconnect();
    };
  }, [raw]);

  return <span ref={nodeRef}>{display}</span>;
}

function handleCardSpotlight(e) {
  const card = e.currentTarget;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(1)}px`);
  card.style.setProperty("--my", `${(e.clientY - r.top).toFixed(1)}px`);
}

const STATS = [
  { value: "98%", label: "Shortlist Accuracy" },
  { value: "50k+", label: "AI Interviews Run" },
  { value: "200+", label: "Hiring Teams" },
  { value: "4.9", label: "", stars: 5 },
];

const STEPS = [
  {
    num: "01",
    tone: "emerald",
    title: "Post Jobs or Apply with Résumé",
    body: "Recruiters publish roles with ATS skill cutoffs and invite codes, while candidates apply from any device for instant semantic résumé matching.",
  },
  {
    num: "02",
    tone: "sky",
    title: "Shortlist & Interview with AI",
    body: "ATS-shortlisted applicants unlock the proctored desktop AI voice interview—or candidates practice privately across HR, technical, and behavioral rounds.",
  },
  {
    num: "03",
    tone: "copper",
    title: "Review Scorecards & Hire",
    body: "Recruiters inspect candidate answers, integrity snapshots, and AI selection verdicts to shortlist and email applicants effortlessly.",
  },
];

const FEATURES = [
  {
    tone: "emerald",
    title: "ATS Résumé Shortlisting",
    body: "Automatically parse candidate résumés, extract verified skills, and shortlist applicants who meet your role's custom ATS cutoff.",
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
    tone: "sky",
    title: "Recruiter Job & Invite Portals",
    body: "Publish openings with shareable VRT invite codes, track live interviewing status, send custom candidate emails, and export reports.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    ),
  },
  {
    tone: "amber",
    title: "Adaptive AI Voice Interviews",
    body: "Lifelike two-way voice AI asks follow-up questions grounded in both the job description and the candidate's résumé.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
        <rect x="2" y="6" width="14" height="12" rx="2" />
      </svg>
    ),
  },
  {
    tone: "violet",
    title: "Fullscreen Integrity Proctoring",
    body: "Browser lockdown, webcam iris calibration, second-face/phone alerts, and periodic snapshots streamed directly to recruiters.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="2" />
      </svg>
    ),
  },
  {
    tone: "rose",
    title: "Practice & Live Company Modes",
    body: "Candidates build confidence with private practice reports, while company interviews reserve detailed scorecards strictly for recruiters.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
      </svg>
    ),
  },
  {
    tone: "copper",
    title: "Structured Hiring Verdicts",
    body: "Receive clear readiness scores across correctness, clarity, depth, pacing, and integrity risk to shortlist top talent faster.",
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
    desc: "For candidates applying & prepping",
    cta: "Start Free",
    to: "/login?mode=register",
    popular: false,
    items: [
      "Apply to live company roles",
      "Instant ATS résumé skill check",
      "Practice AI voice interviews",
      "Private practice feedback",
    ],
  },
  {
    name: "Candidate Pro",
    price: "$7",
    period: "per month",
    desc: "For active job seekers",
    cta: "Get Started",
    to: "/login?mode=register",
    popular: true,
    items: [
      "Apply to unlimited actual jobs",
      "Unlimited custom practice rounds",
      "Full job roles & stack library",
      "Voice clarity & pacing analytics",
      "Résumé skill-gap suggestions",
      "Complete interview history",
    ],
  },
  {
    name: "Recruiter",
    price: "$29",
    period: "per month",
    desc: "For hiring managers & startups",
    cta: "Start Hiring",
    to: "/login?mode=register",
    popular: false,
    items: [
      "Post open roles & VRT codes",
      "Automated ATS shortlisting",
      "Proctored AI first-round screens",
      "Live status & integrity snapshots",
      "Custom candidate email tools",
      "Ranked CSV & PDF exports",
    ],
  },
  {
    name: "Enterprise",
    price: "$99",
    period: "per month",
    desc: "For high-volume recruiting teams",
    cta: "Contact Sales",
    href: "mailto:sales@verity.app?subject=Verity%20Enterprise",
    popular: false,
    items: [
      "Unlimited candidate screenings",
      "Custom rubrics & round setups",
      "Team analytics & hiring insights",
      "Custom ATS integrations",
      "White-label portal branding",
      "Training & onboarding",
      "Priority SLA support",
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
      "\"Verity shortlisted my résumé for a live PM opening in seconds, and the adaptive voice interview felt just like a real panel conversation.\"",
  },
  {
    name: "Rohit Gupta",
    role: "Software Engineer @ InnoVista Systems",
    initials: "RG",
    rating: 4,
    quote:
      "\"Using Practice Studio beforehand sharpened my system-design answers, and entering the company invite code took me straight to the verified screen.\"",
  },
  {
    name: "Ananya Singh",
    role: "Head of Talent @ UrbanPalate",
    initials: "AS",
    rating: 5,
    quote:
      "\"Posting a job on Verity cuts our screening week in half—only ATS-shortlisted candidates reach the AI round, and we review scorecards and snapshots in one dashboard.\"",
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
              AI Hiring &amp; Interview Platform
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
              Recruiters post open roles with automated ATS résumé shortlisting and proctored AI first-round screens—while candidates practice realistic voice interviews and apply with confidence.
            </p>

            <div className="hm-hero-ctas">
              <Link className="btn hm-btn-pill" to="/login?mode=register">
                Start Free / Post a Job
              </Link>
              <Link className="btn ghost hm-btn-pill" to="/roles">
                Browse Open Roles
              </Link>
            </div>

            {/* 4-Column Proof Bar with Ease-Out Roll-Up */}
            <div className="hm-stat-bar">
              {STATS.map((s) => (
                <div key={s.label || s.value} className="hm-stat-item">
                  <div className="hm-stat-val"><CountUpStat raw={s.value} /></div>
                  {s.stars ? (
                    <div style={{ marginTop: 4 }}><StarRow count={s.stars} /></div>
                  ) : (
                    <div className="hm-stat-lbl">{s.label}</div>
                  )}
                </div>
              ))}
            </div>

            {/* Living Path to Success Hero Illustration */}
            <ErrorBoundary title="Hero preview">
              <div className="hm-hero-artwork-wrap">
                <div className="hm-hero-artwork-glow" aria-hidden="true" />
                <div className="hm-hero-artwork-card">
                  <HeroPathIllustration />
                </div>
              </div>
            </ErrorBoundary>
          </div>
        </section>

        {/* DUAL-TRACK DOMAIN & CAPABILITY MARQUEE */}
        <section className="marquee-band" aria-label="Covered hiring roles and platform capabilities">
          <div className="marquee-row marquee-row-fwd">
            {[...MARQUEE_ROW_1, ...MARQUEE_ROW_1].map((item, idx) => (
              <span key={`r1-${idx}`} className="marquee-pill">
                <span className="marquee-pill-dot" aria-hidden="true" />
                {item}
              </span>
            ))}
          </div>
          <div className="marquee-row marquee-row-rev">
            {[...MARQUEE_ROW_2, ...MARQUEE_ROW_2].map((item, idx) => (
              <span key={`r2-${idx}`} className="marquee-pill">
                <span className="marquee-pill-dot" style={{ background: "#10b981" }} aria-hidden="true" />
                {item}
              </span>
            ))}
          </div>
        </section>

        {/* 2. HOW IT WORKS + GLOSSY DEVICE WALKTHROUGH */}
        <section id="how-it-works" className="hm-section">
          <div className="landing-inner">
            <div className="hm-sec-head reveal" data-reveal="">
              <span className="hm-eyebrow">SIMPLE PROCESS</span>
              <h2 className="hm-h2">
                From Posting &amp; Prep to <span className="hm-accent">Success</span>
              </h2>
              <p className="hm-sec-sub">
                Built for both sides of hiring: recruiters shortlist résumés automatically by ATS fit while candidates interview seamlessly with AI.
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
              {STEPS.map((s, idx) => (
                <article
                  key={s.num}
                  className="hm-step-card spotlight-card reveal"
                  data-reveal=""
                  data-delay={idx * 90}
                  onPointerMove={handleCardSpotlight}
                >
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
                Everything Needed to <span className="hm-accent">Hire &amp; Excel</span>
              </h2>
              <p className="hm-sec-sub">
                Verity unites semantic ATS résumé screening, proctored AI voice rounds, and structured scorecards in one platform.
              </p>
            </div>

            <div className="hm-features-grid">
              {FEATURES.map((f, idx) => (
                <article
                  key={f.title}
                  className="hm-feature-card spotlight-card reveal"
                  data-reveal=""
                  data-delay={idx * 70}
                  onPointerMove={handleCardSpotlight}
                >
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
              {PRICING.map((plan, idx) => (
                <article
                  key={plan.name}
                  className={`hm-price-card spotlight-card reveal ${plan.popular ? "hm-price-popular" : ""}`}
                  data-reveal=""
                  data-delay={idx * 80}
                  onPointerMove={handleCardSpotlight}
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
                Loved by <span className="hm-accent">Candidates &amp; Teams</span>
              </h2>
              <p className="hm-sec-sub">
                Hear from professionals who landed roles and hiring teams automating first-round screening with Verity.
              </p>
            </div>

            <div className="hm-testimonials-grid">
              {TESTIMONIALS.map((t, idx) => (
                <article
                  key={t.name}
                  className="hm-testi-card spotlight-card reveal"
                  data-reveal=""
                  data-delay={idx * 90}
                  onPointerMove={handleCardSpotlight}
                >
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
                {jobs.map((j, idx) => (
                  <Link
                    key={j._id}
                    to={`/jobs/${j.joinCode || j._id}`}
                    className="job-card-link spotlight-card reveal"
                    data-reveal=""
                    data-delay={idx * 85}
                    onPointerMove={handleCardSpotlight}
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
              Ready to <span className="hm-accent">Hire or Launch Your Career?</span>
            </h2>
            <p className="hm-sec-sub" style={{ maxWidth: 580, margin: "12px auto 28px" }}>
              Publish a job opening with automated ATS shortlisting in minutes, or practice your next AI voice interview free today.
            </p>
            <Link className="btn hm-btn-pill hm-cta-btn" to="/login?mode=register">
              Get Started Free →
            </Link>
            <div className="muted small" style={{ marginTop: 14 }}>
              No credit card required · For candidates &amp; hiring teams · Free tier available
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
