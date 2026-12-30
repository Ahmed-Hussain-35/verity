import { useEffect, useRef, useState } from "react";
import { MAX_CALIBRATION_BOUNDS, getSavedBaseline, sampleStableGazeMetrics, saveBaseline } from "../utils/proctor";

const STEPS = [
  {
    id: "center",
    label: "1. Screen Center",
    hint: "Sit naturally looking straight at this center dot (above your camera preview) and click it.",
    posClass: "pos-screen-center",
    lockHead: false,
  },
  {
    id: "bottom",
    label: "2. Eyeballs Down (Bottom Bezel)",
    hint: "Keep your head still — rotate only your eyeballs down to this bottom dot and click.",
    posClass: "pos-bottom-center",
    lockHead: true,
  },
  {
    id: "left",
    label: "3. Eyeballs Left (Left Edge)",
    hint: "Keep your head straight — shift only your eyes to this left dot and click.",
    posClass: "pos-mid-left",
    lockHead: true,
  },
  {
    id: "right",
    label: "4. Eyeballs Right (Right Edge)",
    hint: "Keep your head straight — shift only your eyes to this right dot to finish.",
    posClass: "pos-mid-right",
    lockHead: true,
  },
];

export default function ScreenCalibrator({ open, videoEl, onClose, onSaved }) {
  const previewRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const onSavedRef = useRef(onSaved);
  onCloseRef.current = onClose;
  onSavedRef.current = onSaved;

  const [stepIdx, setStepIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pts, setPts] = useState({});

  const screenW = typeof window !== "undefined" ? window.screen?.width || window.innerWidth : 0;
  const screenH = typeof window !== "undefined" ? window.screen?.height || window.innerHeight : 0;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    setBusy(false);
    setErr("");
    setPts({});
    const onKey = (e) => {
      if (e.key === "Escape") onCloseRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open || !previewRef.current) return;
    const attach = () => {
      if (previewRef.current && videoEl?.srcObject && previewRef.current.srcObject !== videoEl.srcObject) {
        previewRef.current.srcObject = videoEl.srcObject;
        previewRef.current.play().catch(() => {});
        return true;
      }
      return Boolean(previewRef.current?.srcObject);
    };
    if (attach()) return;
    const poll = setInterval(() => {
      if (attach()) clearInterval(poll);
    }, 100);
    return () => clearInterval(poll);
  }, [open, videoEl]);

  if (!open) return null;

  const currStep = STEPS[stepIdx];

  async function captureStep(step, ignoreHeadLock = false) {
    const targetVideo = previewRef.current?.readyState >= 2 ? previewRef.current : videoEl;
    if (busy || !targetVideo) return;
    if (targetVideo.readyState < 2) {
      setErr("Camera feed is still warming up — wait 1 second and click again.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const m = await sampleStableGazeMetrics(targetVideo, 6);
      if (!m) {
        setErr("Face not detected cleanly — adjust lighting or center your face in the preview and click again.");
        return;
      }

      if (step.lockHead && !ignoreHeadLock && pts.center) {
        const dyaw = Math.abs(m.yaw - pts.center.yaw);
        const dpitch = Math.abs(m.pitch - pts.center.pitch);
        if (dyaw > 0.04 || dpitch > 0.04) {
          setErr("Head moved slightly — keep your head straight and move only your eyeballs (or click 'Use natural head angle').");
          return;
        }
      }

      const nextPts = { ...pts, [step.id]: m };
      setPts(nextPts);

      if (stepIdx < STEPS.length - 1) {
        setStepIdx((i) => i + 1);
        return;
      }

      const prev = getSavedBaseline();
      const center = nextPts.center || prev || m;
      const bottom = nextPts.bottom;
      const left = nextPts.left;
      const right = nextPts.right;

      const sideYaws = [left, right]
        .filter(Boolean)
        .map((p) => Math.abs(p.yaw - center.yaw));
      const sideIrises = [left, right]
        .filter(Boolean)
        .map((p) => Math.abs(p.irisX - center.irisX));
      const sideLooks = [left, right].filter(Boolean).map((p) => p.lookSide || 0);

      const bounds = {
        userCalibrated: true,
        eyeballCalibrated: true,
        maxPitchDown: Math.min(
          MAX_CALIBRATION_BOUNDS.maxPitchDown,
          Math.max(0.045, Number(((bottom ? bottom.pitch - center.pitch : 0.065)).toFixed(4)))
        ),
        maxIrisDown: Math.min(
          MAX_CALIBRATION_BOUNDS.maxIrisDown,
          Math.max(0.08, Number(((bottom ? bottom.irisY - center.irisY : 0.115)).toFixed(4)))
        ),
        maxIrisCornerDown: Math.min(
          MAX_CALIBRATION_BOUNDS.maxIrisCornerDown,
          Math.max(0.025, Number(((bottom ? bottom.irisCornerY - center.irisCornerY : 0.040)).toFixed(4)))
        ),
        maxLookDown: Math.min(
          MAX_CALIBRATION_BOUNDS.maxLookDown,
          Math.max(0.28, Number((bottom?.lookDown ?? 0.38).toFixed(4)))
        ),
        maxYawSide: Math.min(
          MAX_CALIBRATION_BOUNDS.maxYawSide,
          Math.max(0.065, Number((sideYaws.length ? Math.max(...sideYaws) : 0.09).toFixed(4)))
        ),
        maxIrisSide: Math.min(
          MAX_CALIBRATION_BOUNDS.maxIrisSide,
          Math.max(0.08, Number((sideIrises.length ? Math.max(...sideIrises) : 0.115).toFixed(4)))
        ),
        maxLookSide: Math.min(
          MAX_CALIBRATION_BOUNDS.maxLookSide,
          Math.max(0.26, Number((sideLooks.length ? Math.max(...sideLooks) : 0.36).toFixed(4)))
        ),
      };

      const saved = {
        yaw: center.yaw,
        pitch: center.pitch,
        irisX: center.irisX,
        irisY: center.irisY,
        irisCornerY: center.irisCornerY,
        calibratedAt: Date.now(),
        calibV: 2,
        bounds,
        screenMeta: { width: screenW, height: screenH, dpr },
      };
      saveBaseline(saved);
      onSavedRef.current?.(saved);
      onCloseRef.current?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen-calib-overlay" role="dialog" aria-modal="true" aria-label="Laptop screen and eyeball calibration">
      {STEPS.map((st, idx) => {
        const done = Boolean(pts[st.id]);
        const active = idx === stepIdx;
        if (!active && !done) return null;
        return (
          <button
            key={st.id}
            type="button"
            disabled={busy || !active}
            onClick={() => captureStep(st)}
            className={`screen-calib-dot ${st.posClass} ${active ? "active" : "done"}`}
          >
            <span className="dot-pulse" />
            <span>{done && !active ? "✓" : busy && active ? "Sampling..." : st.label}</span>
          </button>
        );
      })}

      <div className="screen-calib-hud">
        <div className="chips" style={{ justifyContent: "center", margin: 0 }}>
          <span className="chip accent">Display: {screenW} × {screenH}</span>
          <span className="chip ok">Eyeball + Screen Lock</span>
          <span className="chip">Step {stepIdx + 1} / {STEPS.length}</span>
        </div>
        <h3 style={{ margin: "6px 0 4px" }}>Eyeball &amp; Laptop Screen Calibration</h3>
        <p className="small" style={{ margin: 0, color: "#cbd5e1" }}>
          {currStep.hint}
        </p>

        <video ref={previewRef} className="screen-calib-video" autoPlay muted playsInline />

        {err && <div className="error" style={{ width: "100%", margin: 0 }}>{err}</div>}

        <div className="actions" style={{ justifyContent: "center" }}>
          {err && currStep.lockHead && (
            <button
              type="button"
              className="btn small-btn"
              disabled={busy}
              onClick={() => captureStep(currStep, true)}
            >
              Use natural head angle
            </button>
          )}
          <button type="button" className="btn ghost small-btn" onClick={onClose}>
            Cancel (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
