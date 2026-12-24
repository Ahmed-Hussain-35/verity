export default function VerityLogo({ size = 32, animated = false }) {
  return (
    <span className="verity-logo-wrap">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        className={`verity-svg ${animated ? "verity-svg-anim" : ""}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="verityGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#5b8cff" />
            <stop offset="100%" stopColor="#8a5bff" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#verityGrad)" />
        <path
          d="M18 22 L32 45 L46 22"
          fill="none"
          stroke="#ffffff"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="18" r="3.2" fill="#5be3a0" />
      </svg>
    </span>
  );
}
