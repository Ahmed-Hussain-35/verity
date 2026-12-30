import { memo, useEffect, useRef, useState } from "react";
import { captureCompressedSnapshot, startProctoring } from "../utils/proctor";

const ProctorMonitor = memo(function ProctorMonitor({
  onStatusChange,
  onEvent,
  onSnapshot,
  getAudioTelemetry,
  canCheckFocus,
  retryKey = 0,
  variant = "bar",
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const warnTimerRef = useRef(null);
  const snapTimerRef = useRef(null);
  const snapCountRef = useRef(0);
  const lastFlagSnapRef = useRef(0);

  // Keep latest callbacks in refs so startProctoring NEVER restarts on parent re-renders
  const statusCbRef = useRef(onStatusChange);
  const eventCbRef = useRef(onEvent);
  const snapshotCbRef = useRef(onSnapshot);
  const audioCbRef = useRef(getAudioTelemetry);
  const focusCbRef = useRef(canCheckFocus);
  statusCbRef.current = onStatusChange;
  eventCbRef.current = onEvent;
  snapshotCbRef.current = onSnapshot;
  audioCbRef.current = getAudioTelemetry;
  focusCbRef.current = canCheckFocus;

  const [proctorStatus, setProctorStatus] = useState({
    state: "idle",
    text: "Starting camera...",
    calibrated: false,
  });
  const [gazeState, setGazeState] = useState("Centered");
  const [lipSyncState, setLipSyncState] = useState("Synced");
  const [warning, setWarning] = useState("");

  useEffect(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const ctrl = new AbortController();
    let stopFn = () => {};
    let active = true;

    startProctoring({
      videoEl: videoRef.current,
      canvasEl: canvasRef.current,
      signal: ctrl.signal,
      getAudioTelemetry: () => audioCbRef.current?.(),
      canCheckFocus: () => focusCbRef.current?.() ?? true,
      onStatus: (st) => {
        if (!active) return;
        setProctorStatus(st);
        statusCbRef.current?.(st);
      },
      onGaze: (g) => {
        if (active) setGazeState(g);
      },
      onLipSync: (ls) => {
        if (active) setLipSyncState(ls);
      },
      onWarning: (msg) => {
        if (!active) return;
        setWarning(msg);
        clearTimeout(warnTimerRef.current);
        warnTimerRef.current = setTimeout(() => setWarning(""), 4000);
      },
      onEvent: (ev) => {
        if (!active) return;
        eventCbRef.current?.(ev);
        // Capture evidence screenshot whenever a violation occurs (max 1 per 5s)
        const now = Date.now();
        if (
          snapshotCbRef.current &&
          snapCountRef.current < 24 &&
          now - lastFlagSnapRef.current >= 5000
        ) {
          const img = captureCompressedSnapshot(videoRef.current, 320, 0.48);
          if (img) {
            lastFlagSnapRef.current = now;
            snapCountRef.current += 1;
            snapshotCbRef.current({
              kind: "flag",
              detail: ev.detail || ev.type.replace(/_/g, " "),
              image: img,
            });
          }
        }
      },
    }).then((fn) => {
      if (active) stopFn = fn;
      else fn?.();
    });

    const scheduleNextSnap = (delayOverride) => {
      const delayMs =
        typeof delayOverride === "number"
          ? delayOverride
          : 12000 + Math.round(Math.random() * 8000);
      snapTimerRef.current = setTimeout(() => {
        if (!active || snapCountRef.current >= 24) return;
        const img = captureCompressedSnapshot(videoRef.current, 320, 0.48);
        if (img && snapshotCbRef.current) {
          snapCountRef.current += 1;
          snapshotCbRef.current({
            kind: "random",
            detail: "Periodic integrity capture",
            image: img,
          });
          scheduleNextSnap();
        } else {
          // Camera still warming up — retry quickly instead of stopping forever
          scheduleNextSnap(2500);
        }
      }, delayMs);
    };
    scheduleNextSnap(4500 + Math.round(Math.random() * 2000));

    return () => {
      active = false;
      ctrl.abort();
      clearTimeout(warnTimerRef.current);
      clearTimeout(snapTimerRef.current);
      stopFn?.();
    };
  }, [retryKey]);

  return (
    <div className={variant === "stage" ? "proctor-stage-card" : "card proctor-bar"}>
      <div className={variant === "stage" ? "proctor-stage proctor-stage-large" : "proctor-stage"}>
        <video ref={videoRef} className="proctor-video" autoPlay muted playsInline />
        <canvas ref={canvasRef} className="proctor-canvas" />
        <div
          className={`gaze-reticle ${
            gazeState === "Centered"
              ? "locked"
              : gazeState && gazeState !== "Calibrating"
              ? "warn"
              : ""
          }`}
          aria-hidden="true"
        >
          <span className="reticle-corner reticle-tl" />
          <span className="reticle-corner reticle-tr" />
          <span className="reticle-corner reticle-bl" />
          <span className="reticle-corner reticle-br" />
        </div>
      </div>
      <div className="stack" style={variant === "stage" ? { width: "100%", gap: 8 } : { flex: 1, minWidth: 200 }}>
        <div
          className="row"
          style={{ alignItems: "center", gap: 8, justifyContent: variant === "stage" ? "space-between" : "flex-start" }}
        >
          <span className="chip">
            <span
              className={`status-dot ${
                proctorStatus.state === "active"
                  ? "dot-ok"
                  : proctorStatus.state === "unavailable" || proctorStatus.state === "lost"
                  ? "dot-warn"
                  : "dot-pulse"
              }`}
            />
            {proctorStatus.text}
          </span>
          {proctorStatus.calibrated && (
            <>
              <span className={`chip ${gazeState === "Centered" ? "ok" : "warn"}`}>
                Gaze: {gazeState}
              </span>
              <span className={`chip ${lipSyncState === "Mismatch" ? "warn" : "ok"}`}>
                Lip Sync: {lipSyncState}
              </span>
            </>
          )}
        </div>
        {warning && <div className="proctor-warning">{warning}</div>}
      </div>
    </div>
  );
});

export default ProctorMonitor;
