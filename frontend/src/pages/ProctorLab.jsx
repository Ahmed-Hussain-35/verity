import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Topbar from "../components/Topbar";
import ScreenCalibrator from "../components/ScreenCalibrator";
import { useUI } from "../UIContext";
import { getSavedBaseline, startProctoring } from "../utils/proctor";
import {
  GAZE_FEATURES,
  hasCustomGazeModel,
  resetCustomGazeModel,
  trainAndSaveCustomModel,
} from "../utils/gazeModel";

export default function ProctorLab() {
  const { toast } = useUI();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const recLabelRef = useRef(null);

  const [status, setStatus] = useState("Starting...");
  const [gaze, setGaze] = useState("Centered");
  const [probs, setProbs] = useState({ on_screen: 1, off_screen_side: 0, looking_down_lap: 0 });
  const [recording, setRecording] = useState(null);
  const [samples, setSamples] = useState([]);
  const [customActive, setCustomActive] = useState(() => hasCustomGazeModel());
  const forceCalibRef = useRef(false);
  const [calibOpen, setCalibOpen] = useState(false);
  const [savedBaseline, setSavedBaseline] = useState(() => getSavedBaseline());
  const [runKey, setRunKey] = useState(0);

  useEffect(() => {
    recLabelRef.current = recording;
  }, [recording]);

  useEffect(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const ctrl = new AbortController();
    let stopFn = () => {};
    let active = true;
    const forceNow = forceCalibRef.current;
    forceCalibRef.current = false;

    startProctoring({
      videoEl: videoRef.current,
      canvasEl: canvasRef.current,
      forceCalibrate: forceNow,
      signal: ctrl.signal,
      onStatus: (s) => active && setStatus(s.text),
      onBaseline: () => active && toast("Eye center calibration saved", "ok"),
      onGaze: (g) => active && setGaze(g),
      onFeatures: (x, pred) => {
        if (!active) return;
        setProbs(pred.probs);
        if (recLabelRef.current) {
          setSamples((prev) => [...prev, { label: recLabelRef.current, x }]);
        }
      },
    }).then((fn) => {
      if (active) stopFn = fn;
      else fn?.();
    });

    return () => {
      active = false;
      ctrl.abort();
      stopFn?.();
    };
  }, [runKey]);

  const counts = {
    on_screen: samples.filter((s) => s.label === "on_screen").length,
    off_screen_side: samples.filter((s) => s.label === "off_screen_side").length,
    looking_down_lap: samples.filter((s) => s.label === "looking_down_lap").length,
  };

  function trainNow() {
    try {
      const res = trainAndSaveCustomModel(samples);
      setCustomActive(true);
      setRunKey((k) => k + 1);
      toast(`Trained on ${res.count} frames (${Math.round(res.accuracy * 100)}% accuracy)`, "ok");
    } catch (e) {
      toast(e.message, "error");
    }
  }

  function exportCsv() {
    if (!samples.length) {
      toast("Record some samples first.", "error");
      return;
    }
    const header = [...GAZE_FEATURES, "label"].join(",");
    const rows = samples.map((s) => [...s.x.map((v) => v.toFixed(5)), s.label].join(","));
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gaze_samples.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="page">
      <Topbar />

      <div className="card stack">
        <Link className="muted small" to="/profile">← Back to profile</Link>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Proctor Gaze Model Lab</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Test eye &amp; phone detection live or calibrate gaze sensitivity for your camera setup.
            </p>
          </div>
          <span className={`chip ${customActive ? "ok" : ""}`}>
            {customActive ? "Custom calibrated model active" : "Default MLP model active"}
          </span>
        </div>

        <div className="proctor-bar">
          <div className="proctor-stage" style={{ width: 260 }}>
            <video ref={videoRef} className="proctor-video" autoPlay muted playsInline />
            <canvas ref={canvasRef} className="proctor-canvas" />
          </div>
          <div className="stack" style={{ flex: 1 }}>
            <div className="chips" style={{ margin: 0 }}>
              <span className="chip">{status}</span>
              <span className={`chip ${gaze === "Centered" ? "ok" : "warn"}`}>Gaze: {gaze}</span>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="btn small-btn"
                onClick={() => setCalibOpen(true)}
              >
                {savedBaseline?.bounds?.userCalibrated ? "Re-calibrate Eyeball & Screen" : "Calibrate Eyeball & Screen (4 edges)"}
              </button>
              <button
                type="button"
                className="btn ghost small-btn"
                onClick={() => {
                  forceCalibRef.current = true;
                  setRunKey((k) => k + 1);
                }}
              >
                Reset center only
              </button>
              {savedBaseline?.bounds?.userCalibrated && (
                <span className="chip ok">
                  {savedBaseline?.bounds?.eyeballCalibrated ? "Eyeball + Screen calibrated" : "Screen calibrated"}
                  {savedBaseline?.screenMeta?.width ? ` (${savedBaseline.screenMeta.width}×${savedBaseline.screenMeta.height})` : ""}
                </span>
              )}
            </div>
            <div className="stat-grid">
              <div className="stat-box">
                <div className="muted small" style={{ margin: 0 }}>On-screen</div>
                <div className="stat-val">{Math.round(probs.on_screen * 100)}%</div>
              </div>
              <div className="stat-box">
                <div className="muted small" style={{ margin: 0 }}>Off-screen side</div>
                <div className="stat-val">{Math.round(probs.off_screen_side * 100)}%</div>
              </div>
              <div className="stat-box">
                <div className="muted small" style={{ margin: 0 }}>Looking down / lap</div>
                <div className="stat-val">{Math.round(probs.looking_down_lap * 100)}%</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card stack">
        <div className="round-title" style={{ marginTop: 0 }}>1. Record labeled webcam frames</div>
        <p className="muted small" style={{ margin: 0 }}>
          Hold a button (click to start, click again to stop) while naturally doing that action for 5–10 seconds.
        </p>
        <div className="actions">
          {[
            { key: "on_screen", label: "On-screen reading" },
            { key: "off_screen_side", label: "Looking off-screen" },
            { key: "looking_down_lap", label: "Looking down (lap/phone)" },
          ].map((b) => (
            <button
              key={b.key}
              type="button"
              className={`btn small-btn ${recording === b.key ? "danger-solid" : "ghost"}`}
              onClick={() => setRecording((r) => (r === b.key ? null : b.key))}
            >
              {recording === b.key ? `Stop recording (${counts[b.key]})` : `${b.label} (${counts[b.key]})`}
            </button>
          ))}
        </div>

        <div className="actions">
          <button type="button" className="btn small-btn" onClick={trainNow} disabled={samples.length < 15}>
            Train & apply in browser ({samples.length} frames)
          </button>
          <button type="button" className="btn ghost small-btn" onClick={exportCsv} disabled={!samples.length}>
            Export CSV for train_gaze.py
          </button>
          {customActive && (
            <button
              type="button"
              className="btn danger small-btn"
              onClick={() => {
                resetCustomGazeModel();
                setCustomActive(false);
                setRunKey((k) => k + 1);
                toast("Reset to default MLP model", "info");
              }}
            >
              Reset to default model
            </button>
          )}
        </div>
      </div>
      <ScreenCalibrator
        open={calibOpen}
        videoEl={videoRef.current}
        onClose={() => setCalibOpen(false)}
        onSaved={(next) => {
          setSavedBaseline(next);
          forceCalibRef.current = false;
          setRunKey((k) => k + 1);
          toast("Laptop screen boundaries saved!", "ok");
        }}
      />
    </div>
  );
}
