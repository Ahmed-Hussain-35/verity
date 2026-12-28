export default function VerityLogo({ size = 32, animated = false }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={animated ? "verity-logo-animated" : "verity-logo"}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="verityStroke" x1="6" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffc298" />
          <stop offset="55%" stopColor="#ffad76" />
          <stop offset="100%" stopColor="#d97736" />
        </linearGradient>
      </defs>
      {/* Subtle architectural frame arc */}
      <circle
        cx="20"
        cy="20"
        r="17.5"
        stroke="rgba(255, 255, 255, 0.14)"
        strokeWidth="1.25"
        className={animated ? "v-ring" : undefined}
      />
      {/* Left faceted V arm */}
      <path
        d="M10.5 12.5 L20 29.5"
        stroke="#f6f3ec"
        strokeWidth="3.1"
        strokeLinecap="round"
        className={animated ? "v-arm-left" : undefined}
      />
      {/* Right copper verified V arm */}
      <path
        d="M20 29.5 L29.5 11.5"
        stroke="url(#verityStroke)"
        strokeWidth="3.1"
        strokeLinecap="round"
        className={animated ? "v-arm-right" : undefined}
      />
      {/* Precision apex diamond */}
      <path
        d="M20 8.5 L22.2 12 L20 15.5 L17.8 12 Z"
        fill="#ffad76"
        className={animated ? "v-apex" : undefined}
      />
    </svg>
  );
}
