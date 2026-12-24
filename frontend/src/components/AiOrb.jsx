import { memo } from "react";

const AiOrb = memo(function AiOrb({ state = "idle", ringRef, label }) {
  return (
    <div className={`orb-wrap orb-${state}`}>
      <div className="orb-stage">
        {state === "listening" && (
          <div ref={ringRef} className="orb-listen-ring" aria-hidden="true" />
        )}
        {state === "speaking" && <div className="orb-speak-wave" aria-hidden="true" />}
        <div className="orb-core" />
      </div>
      {label && <div className="muted small" style={{ margin: 0 }}>{label}</div>}
    </div>
  );
});

export default AiOrb;
