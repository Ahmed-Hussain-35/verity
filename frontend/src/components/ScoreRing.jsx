export default function ScoreRing({ value = 0, max = 100, label = "", suffix = "%", size = 76 }) {
  const pct = Math.max(0, Math.min(100, (Number(value) / max) * 100));
  const r = 30;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const color = pct >= 70 ? "#059669" : pct >= 45 ? "#4f46e5" : "#dc2626";

  return (
    <div className="score-ring-wrap">
      <svg width={size} height={size} viewBox="0 0 72 72" className="score-ring-svg">
        <circle cx="36" cy="36" r={r} stroke="var(--ring-track, rgba(15, 23, 42, 0.09))" strokeWidth="4.5" fill="none" />
        <circle
          cx="36"
          cy="36"
          r={r}
          stroke={color}
          strokeWidth="4.5"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 36 36)"
          className="score-ring-arc"
        />
        <text x="36" y="40" textAnchor="middle" fill="var(--text)" fontSize="13.5" fontWeight="600">
          {max === 5 ? Number(value).toFixed(1) : Math.round(Number(value))}
          {suffix}
        </text>
      </svg>
      {label && <span className="muted small" style={{ margin: 0 }}>{label}</span>}
    </div>
  );
}
