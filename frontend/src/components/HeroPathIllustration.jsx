import { useRef } from "react";

export default function HeroPathIllustration() {
  const wrapRef = useRef(null);
  const rafRef = useRef(0);

  function handlePointerMove(e) {
    const el = wrapRef.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      el.style.setProperty("--px", (nx * 10).toFixed(2) + "px");
      el.style.setProperty("--py", (ny * 8).toFixed(2) + "px");
    });
  }

  function handlePointerLeave() {
    const el = wrapRef.current;
    if (!el) return;
    el.style.setProperty("--px", "0px");
    el.style.setProperty("--py", "0px");
  }

  return (
    <div
      ref={wrapRef}
      className="hero-path-interactive"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      role="img"
      aria-label="Path to success illustration showing candidate progression from scheduling and ATS feedback to celebration at the summit"
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 520" fill="none" className="hm-hero-img">
        <defs>
          <radialGradient id="heroSkyWash" cx="54%" cy="38%" r="60%">
            <stop offset="0%" stopColor="var(--hero-wash-1, #e0e7ff)" stopOpacity="0.7" />
            <stop offset="55%" stopColor="var(--hero-wash-2, #f1f5f9)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--hero-wash-3, #ffffff)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="heroPathSide" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#6366f1" />
          </linearGradient>
          <linearGradient id="heroPathTop" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--hero-road-1, #f8fafc)" />
            <stop offset="100%" stopColor="var(--hero-road-2, #ffffff)" />
          </linearGradient>
          <filter id="heroCardDrop" x="-12%" y="-12%" width="124%" height="128%">
            <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#0f172a" floodOpacity="0.18" />
          </filter>
        </defs>

        <rect width="960" height="520" fill="var(--hero-svg-bg, #fbfdff)" />
        <ellipse cx="520" cy="240" rx="450" ry="230" fill="url(#heroSkyWash)" />

        {/* Soft geometric clouds with subtle drift */}
        <g className="hero-parallax-back">
          <path d="M110 156 h92 a16 16 0 0 0 0-32 a24 24 0 0 0-44-12 a20 20 0 0 0-36 10 a14 14 0 0 0-12 34 z" fill="var(--hero-cloud, #e2e8f0)" fillOpacity="0.58" />
          <path d="M276 112 h68 a11 11 0 0 0 0-22 a17 17 0 0 0-31-8 a14 14 0 0 0-26 7 a10 10 0 0 0-11 23 z" fill="var(--hero-cloud, #e2e8f0)" fillOpacity="0.46" />
          <path d="M718 198 h84 a13 13 0 0 0 0-26 a20 20 0 0 0-38-10 a16 16 0 0 0-32 8 a12 12 0 0 0-14 28 z" fill="var(--hero-cloud, #e2e8f0)" fillOpacity="0.58" />
        </g>

        {/* 3D Winding Path Extrusion */}
        <path
          d="M170 520 C 280 460, 560 440, 580 375 C 598 320, 355 340, 350 265 C 345 190, 570 210, 585 155 C 595 120, 550 112, 550 112 L 735 126 L 735 520 Z"
          fill="var(--hero-cliff, #eef2ff)"
          stroke="var(--hero-ink, #1e293b)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M350 265 C 352 330, 580 320, 580 375 L 580 432 C 510 432, 350 400, 350 325 Z"
          fill="url(#heroPathSide)"
          fillOpacity="0.88"
          stroke="var(--hero-ink, #1e293b)"
          strokeWidth="2"
        />

        {/* Top Road Surface */}
        <path
          d="M170 520 C 280 460, 560 440, 580 375 C 598 320, 355 340, 350 265 C 345 190, 570 210, 585 155 C 595 120, 550 112, 550 112 L 668 95 C 668 95, 725 104, 735 126 C 745 158, 635 208, 628 242 C 622 276, 700 326, 682 390 C 664 456, 420 486, 360 520 Z"
          fill="url(#heroPathTop)"
          stroke="var(--hero-ink, #1e293b)"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Continuously Flowing Dashed Center Arrow Trail */}
        <path
          className="hero-path-flow"
          d="M270 510 C 370 468, 622 440, 632 380 C 642 325, 412 320, 410 262 C 408 205, 628 190, 632 135"
          stroke="#4f46e5"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray="8 8"
        />
        <path d="M624 142 L633 130 L640 144" stroke="#4f46e5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />

        {/* Floating Milestone Cards */}
        <g className="hero-parallax-front">
          <g transform="translate(274, 294)" filter="url(#heroCardDrop)">
            <g className="hero-float-1">
              <path d="M22 42 L22 96 L48 96" stroke="var(--hero-ink, #1e293b)" strokeWidth="1.8" />
              <rect width="52" height="44" rx="10" fill="var(--hero-card, #ffffff)" stroke="var(--hero-ink, #1e293b)" strokeWidth="1.8" />
              <rect x="8" y="8" width="26" height="6" rx="3" fill="var(--hero-chip, #e0e7ff)" />
              <line x1="8" y1="20" x2="36" y2="20" stroke="#94a3b8" strokeWidth="2" />
              <line x1="8" y1="28" x2="28" y2="28" stroke="#cbd5e1" strokeWidth="2" />
              <circle cx="42" cy="34" r="11" fill="#4f46e5" stroke="var(--hero-ink, #1e293b)" strokeWidth="1.6" />
              <path d="M42 29 L42 34 L46 36" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          </g>

          <g transform="translate(494, 200)" filter="url(#heroCardDrop)">
            <g className="hero-float-2">
              <path d="M26 42 L26 84" stroke="var(--hero-ink, #1e293b)" strokeWidth="1.8" />
              <rect width="54" height="40" rx="10" fill="var(--hero-card, #ffffff)" stroke="var(--hero-ink, #1e293b)" strokeWidth="1.8" />
              <path d="M18 40 L24 47 L30 40" fill="var(--hero-card, #ffffff)" stroke="var(--hero-ink, #1e293b)" strokeWidth="1.8" />
              <line x1="10" y1="14" x2="26" y2="14" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="10" y1="22" x2="24" y2="22" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
              <rect x="30" y="9" width="18" height="20" rx="5" fill="#4f46e5" />
              <path d="M35 20 L38 23 L44 15" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>

          <g transform="translate(534, 344)" filter="url(#heroCardDrop)">
            <g className="hero-float-3">
              <rect width="54" height="40" rx="10" fill="var(--hero-card, #ffffff)" stroke="var(--hero-ink, #1e293b)" strokeWidth="1.8" />
              <line x1="10" y1="15" x2="30" y2="15" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="10" y1="24" x2="26" y2="24" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="40" cy="20" r="9" fill="#10b981" />
              <path d="M36 20 L39 23 L44 17" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
        </g>

        {/* Character 1 (Bottom-left) */}
        <g transform="translate(178, 340)">
          <path d="M24 88 L20 132 L14 134 M36 88 L40 132 L46 134" stroke="#1e293b" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="16" y="42" width="28" height="48" rx="10" fill="#4f46e5" stroke="#1e293b" strokeWidth="2" />
          <path d="M16 48 L10 82 M44 48 L50 82" stroke="#1e293b" strokeWidth="6.5" strokeLinecap="round" />
          <circle cx="30" cy="24" r="15" fill="#1e293b" />
          <circle cx="30" cy="26" r="11" fill="#f3c6a5" stroke="#1e293b" strokeWidth="1.8" />
          <path d="M20 22 C24 14, 38 14, 41 24" fill="#1e293b" />
        </g>

        {/* Character 2 (Mid-path) */}
        <g transform="translate(382, 168)">
          <path d="M24 86 L21 130 L15 132 M36 86 L39 130 L45 132" stroke="#1e293b" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="16" y="42" width="28" height="46" rx="10" fill="#6366f1" stroke="#1e293b" strokeWidth="2" />
          <path d="M16 48 L9 80 M44 48 L51 80" stroke="#1e293b" strokeWidth="6.5" strokeLinecap="round" />
          <circle cx="30" cy="24" r="15" fill="#1e293b" />
          <circle cx="30" cy="26" r="11" fill="#f3c6a5" stroke="#1e293b" strokeWidth="1.8" />
          <path d="M21 21 C25 14, 38 15, 41 23" fill="#1e293b" />
        </g>

        {/* Character 3 (Summit Celebration + Animated Confetti) */}
        <g transform="translate(598, 22)">
          <g className="hero-confetti">
            <rect x="-12" y="10" width="5" height="11" rx="2" transform="rotate(-24 -12 10)" fill="#4f46e5" />
            <rect x="78" y="8" width="5" height="11" rx="2" transform="rotate(28 78 8)" fill="#10b981" />
            <circle cx="6" cy="-4" r="4" fill="#f59e0b" />
            <circle cx="70" cy="48" r="3.5" fill="#4f46e5" />
            <path d="M-16 36 L-6 40 M76 32 L86 28" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          </g>
          <g className="hero-celebrate-jump">
            <path d="M26 78 L16 102 L26 116 M40 78 L52 96 L42 114" stroke="#1e293b" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="20" y="38" width="28" height="44" rx="10" fill="#10b981" stroke="#1e293b" strokeWidth="2" />
            <path d="M20 44 L2 20 M48 44 L66 20" stroke="#4f46e5" strokeWidth="6.5" strokeLinecap="round" />
            <circle cx="2" cy="18" r="4.5" fill="#f3c6a5" stroke="#1e293b" strokeWidth="1.5" />
            <circle cx="66" cy="18" r="4.5" fill="#f3c6a5" stroke="#1e293b" strokeWidth="1.5" />
            <circle cx="34" cy="20" r="14" fill="#1e293b" />
            <circle cx="34" cy="22" r="11" fill="#f3c6a5" stroke="#1e293b" strokeWidth="1.8" />
            <path d="M29 25 C31 28, 37 28, 39 25" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        </g>
      </svg>
    </div>
  );
}
