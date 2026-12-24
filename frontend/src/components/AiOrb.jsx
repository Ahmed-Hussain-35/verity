export default function AiOrb({ state = "idle", micLevel = 0, label }) {
  const scale = state === "listening" ? 1 + Math.min(0.22, (micLevel / 100) * 0.22) : 1;

  return (
    <div className={`orb-wrap orb-${state}`}>
      <div className="orb-stage">
        {state === "listening" && (
          <div
            className="orb-listen-ring"
            style={{ transform: `scale(${scale})` }}
            aria-hidden="true"
          />
        )}
        {state === "speaking" && <div className="orb-speak-wave" aria-hidden="true" />}
        <div className="orb-core" />
      </div>
      {label && <div className="muted small" style={{ margin: 0 }}>{label}</div>}
    </div>
  );
}
