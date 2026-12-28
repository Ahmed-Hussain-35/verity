import { memo } from "react";

const AiOrb = memo(function AiOrb({ state = "idle", ringRef, label }) {
  return (
    <div className={`orb-wrap orb-${state}`}>
      <div className="orb-stage">
        <div className="orb-aura" aria-hidden="true" />

        {state === "speaking" && (
          <>
            <div className="orb-speak-wave wave-1" aria-hidden="true" />
            <div className="orb-speak-wave wave-2" aria-hidden="true" />
            <div className="orb-speak-wave wave-3" aria-hidden="true" />
          </>
        )}

        {state === "listening" && (
          <div ref={ringRef} className="orb-listen-scale" aria-hidden="true">
            <div className="orb-listen-ring" />
          </div>
        )}

        {state === "processing" && <div className="orb-proc-ring" aria-hidden="true" />}

        <div className="orb-core">
          {state === "speaking" && (
            <div className="orb-eq" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          )}
        </div>
      </div>
      {state === "listening" && (
        <div className="mic-eq-bars" aria-hidden="true">
          <span /><span /><span /><span /><span /><span /><span />
        </div>
      )}
      {label && <div className="muted small" style={{ margin: 0 }}>{label}</div>}
    </div>
  );
});

export default AiOrb;
