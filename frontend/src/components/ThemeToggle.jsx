import { useId } from "react";
import { useTheme } from "../utils/theme";

export default function ThemeToggle({ compact = false }) {
  const { isDark, toggle } = useTheme();
  const maskId = useId();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      className={`theme-switch ${isDark ? "is-dark" : "is-light"} ${compact ? "compact" : ""}`}
      onClick={toggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Dark mode on — switch to light mode" : "Light mode on — switch to dark mode"}
    >
      <span className="theme-switch-track" aria-hidden="true">
        {/* Background scenery: twinkling night stars on the left, subtle sun rays/clouds on the right */}
        <span className="theme-switch-stars">
          <span className="s1" />
          <span className="s2" />
          <span className="s3" />
        </span>
        <span className="theme-switch-clouds">
          <span className="c1" />
          <span className="c2" />
        </span>

        {/* Sliding knob containing the morphing Sun / Crescent Moon */}
        <span className="theme-switch-thumb">
          <svg
            className="theme-celestial-svg"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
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
              r={isDark ? 8.4 : 5}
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
          </svg>
        </span>
      </span>
    </button>
  );
}
