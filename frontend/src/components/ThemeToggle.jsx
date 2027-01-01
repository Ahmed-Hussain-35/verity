import { useId } from "react";
import { useTheme } from "../utils/theme";

export default function ThemeToggle({ compact = false }) {
  const { isDark, toggle } = useTheme();
  const maskId = useId();

  return (
    <button
      type="button"
      className={`theme-toggle-btn ${isDark ? "is-dark" : "is-light"} ${compact ? "compact" : ""}`}
      onClick={toggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span className="theme-toggle-track" aria-hidden="true">
        <span className="theme-toggle-glow" />
        <svg
          className="theme-celestial-svg"
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <mask id={maskId}>
            <rect x="0" y="0" width="24" height="24" fill="white" />
            <circle className="theme-moon-cut" cx="12" cy="4" r="9" fill="black" />
          </mask>

          <circle
            className="theme-core"
            cx="12"
            cy="12"
            r={isDark ? 8.2 : 5}
            fill="currentColor"
            mask={`url(#${maskId})`}
          />

          <g className="theme-sun-rays">
            <line x1="12" y1="1.6" x2="12" y2="3.4" />
            <line x1="12" y1="20.6" x2="12" y2="22.4" />
            <line x1="4.6" y1="4.6" x2="5.9" y2="5.9" />
            <line x1="18.1" y1="18.1" x2="19.4" y2="19.4" />
            <line x1="1.6" y1="12" x2="3.4" y2="12" />
            <line x1="20.6" y1="12" x2="22.4" y2="12" />
            <line x1="4.6" y1="19.4" x2="5.9" y2="18.1" />
            <line x1="18.1" y1="5.9" x2="19.4" y2="4.6" />
          </g>

          <g className="theme-moon-stars" fill="currentColor" stroke="none">
            <circle cx="19" cy="5.5" r="1.15" />
            <circle cx="21" cy="10.2" r="0.8" />
          </g>
        </svg>
      </span>
      {!compact && <span className="theme-toggle-label">{isDark ? "Dark" : "Light"}</span>}
    </button>
  );
}
