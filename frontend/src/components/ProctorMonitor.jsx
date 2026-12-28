import { memo, useEffect, useRef, useState } from "react";
import { startProctoring } from "../utils/proctor";

const ProctorMonitor = memo(function ProctorMonitor({ onStatusChange, onEvent, variant = "bar" }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const warnTimerRef = useRef(null);

  const [proctorStatus, setProctorStatus] = useState({
    state: "idle",
    text: "Starting integrity monitor...",
    calibrated: false,
  });
  const [gazeState, setGazeState] = useState("Centered");
  const [warning, setWarning] = useState("");

  useEffect(() => {
    if (!videoRef.current || !canvasRef.current) return;
    let stopFn = () => {};
    let active = true;

    startProctoring({
      videoEl: videoRef.current,
      canvasEl: canvasRef.current,
      onStatus: (st) => {
        if (!active) return;
        setProctorStatus(st);
        onStatusChange?.(st);
      },
      onGaze: (g) => {
        if (active) setGazeState(g);
      },
      onWarning: (msg) => {
        if (!active) return;
        setWarning(msg);
        clearTimeout(warnTimerRef.current);
        warnTimerRef.current = setTimeout(() => setWarning(""), 4000);
      },
      onEvent: (ev) => {
        if (active) onEvent?.(ev);
      },
    }).then((fn) => {
      if (active) stopFn = fn;
      else fn?.();
    });

    return () => {
      active = false;
      clearTimeout(warnTimerRef.current);
      stopFn?.();
    };
  }, [onEvent, onStatusChange]);

  return (
    <div className={variant === "stage" ? "proctor-stage-card" : "card proctor-bar"}>
      <div className={variant === "stage" ? "proctor-stage proctor-stage-large" : "proctor-stage"}>
        <video ref={videoRef} className="proctor-video" autoPlay muted playsInline />
        <canvas ref={canvasRef} className="proctor-canvas" />
      </div>
      <div className="stack" style={variant === "stage" ? { width: "100%", gap: 8 } : { flex: 1, minWidth: 200 }}>
        <div className="row" style={{ alignItems: "center", gap: 8, justifyContent: variant === "stage" ? "space-between" : "flex-start" }}>
          <span className="chip">
            <span
              className={`status-dot ${
                proctorStatus.state === "active"
                  ? "dot-ok"
                  : proctorStatus.state === "unavailable"
                  ? "dot-warn"
                  : "dot-pulse"
              }`}
            />
            {proctorStatus.text}
          </span>
          {proctorStatus.calibrated && (
            <span className={`chip ${gazeState === "Centered" ? "ok" : "warn"}`}>
              Gaze: {gazeState}
            </span>
          )}
        </div>
        {warning && <div className="proctor-warning">{warning}</div>}
      </div>
    </div>
  );
});

export default ProctorMonitor;
