import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import VerityLogo from "../components/Logo";
import DesktopRequired from "../components/DesktopRequired";
import { useIsMobile } from "../utils/device";
import { captureCompressedSnapshot, getSavedBaseline, MAX_CALIBRATION_BOUNDS, sampleVideoGazeMetrics, saveBaseline } from "../utils/proctor";

const ROUND_LABEL = { hr: "HR", technical: "Technical", behavioral: "Behavioral" };

export default function Lobby() {
  const { applicationId, interviewId } = useParams();
  const [searchParams] = useSearchParams();
  const isTest = searchParams.get("test") === "1";
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const audioCtxRef = useRef(null);
  const snapTimerRef = useRef(null);

  const [meta, setMeta] = useState(null); // { title, subtitle, rounds, mode, blocked }
  const [devices, setDevices] = useState("checking"); // checking | ok | blocked
  const [audioOk, setAudioOk] = useState(false);
  const [videoOk, setVideoOk] = useState(false);
  const [level, setLevel] = useState(0);
  const [baselinePhoto, setBaselinePhoto] = useState("");
  const [calibCenter, setCalibCenter] = useState(() => getSavedBaseline());
  const [calibBusy, setCalibBusy] = useState(false);
  const [calibMsg, setCalibMsg] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const stopDevices = useCallback(() => {
    clearTimeout(snapTimerRef.current);
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  const capturePhoto = useCallback(() => {
    const img = captureCompressedSnapshot(videoRef.current, 320, 0.5);
    if (img) setBaselinePhoto(img);
    return img;
  }, []);

  const checkDevices = useCallback(async () => {
    setError("");
    setDevices("checking");
    setBaselinePhoto("");
    stopDevices();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;

      const vTracks = stream.getVideoTracks();
      const aTracks = stream.getAudioTracks();
      const hasVideo = vTracks.some((t) => t.readyState === "live");
      const hasAudio = aTracks.some((t) => t.readyState === "live");
      setVideoOk(hasVideo);
      setAudioOk(hasAudio);

      if (!hasVideo || !hasAudio) {
        stopDevices();
        setDevices("blocked");
        return;
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setLevel(Math.min(100, Math.round(avg * 2.6)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();

      setDevices("ok");
      snapTimerRef.current = setTimeout(async () => {
        capturePhoto();
        const centerPt = await sampleVideoGazeMetrics(videoRef.current).catch(() => null);
        if (centerPt && !getSavedBaseline()) {
          const next = {
            yaw: centerPt.yaw,
            pitch: centerPt.pitch,
            irisX: centerPt.irisX,
            irisY: centerPt.irisY,
            bounds: {
              maxPitchDown: 0.06,
              maxIrisDown: 0.13,
              maxLookDown: 0.38,
              maxYawSide: 0.12,
              maxIrisSide: 0.15,
              maxLookSide: 0.42,
            },
          };
          saveBaseline(next);
          setCalibCenter(next);
        }
      }, 900);
    } catch {
      setVideoOk(false);
      setAudioOk(false);
      setDevices("blocked");
    }
  }, [capturePhoto, stopDevices]);

  useEffect(() => {
    if (isMobile) return;
    if (interviewId) {
      api(`/api/interviews/${interviewId}`)
        .then((iv) =>
          setMeta({
            title: iv.role,
            subtitle: isTest ? "Proctoring & Voice Test Session" : "Interview Session",
            rounds: ["hr", "technical", "behavioral"].filter((r) =>
              (iv.questions || []).some((q) => q.round === r)
            ),
            mode: iv.mode,
            blocked: iv.status === "completed",
          })
        )
        .catch((e) => setError(e.message));
    } else if (applicationId) {
      api(`/api/applications/${applicationId}`)
        .then((app) =>
          setMeta({
            title: app.job?.title,
            subtitle: app.job?.company,
            rounds: app.job?.interview?.rounds || [],
            mode: app.job?.interview?.mode,
            blocked:
              app.status === "resume_rejected" ||
              app.status === "rejected" ||
              (!app.interview && app.job?.status && app.job.status !== "open"),
          })
        )
        .catch((e) => setError(e.message));
    }
  }, [applicationId, interviewId, isMobile, isTest]);

  useEffect(() => {
    if (isMobile || !meta || meta.blocked) return;
    checkDevices();
    return stopDevices;
  }, [isMobile, meta, checkDevices, stopDevices]);

  async function calibrateScreenBound(kind) {
    if (!videoRef.current || devices !== "ok") return;
    setCalibBusy(true);
    setCalibMsg("");
    try {
      const pt = await sampleVideoGazeMetrics(videoRef.current);
      if (!pt) {
        setCalibMsg("Keep your face centered and retry.");
        return;
      }
      const curr = calibCenter || getSavedBaseline() || {
        yaw: pt.yaw,
        pitch: pt.pitch,
        irisX: pt.irisX,
        irisY: pt.irisY,
      };
      const prevBounds = curr.bounds || {
        maxPitchDown: 0.06,
        maxIrisDown: 0.13,
        maxLookDown: 0.38,
        maxYawSide: 0.12,
        maxIrisSide: 0.15,
        maxLookSide: 0.42,
      };
      let next = curr;
      if (kind === "center") {
        next = { yaw: pt.yaw, pitch: pt.pitch, irisX: pt.irisX, irisY: pt.irisY, bounds: prevBounds };
        setCalibMsg("Center gaze saved.");
      } else if (kind === "bottom") {
        next = {
          ...curr,
          bounds: {
            ...prevBounds,
            userCalibrated: true,
            maxPitchDown: Math.min(
              MAX_CALIBRATION_BOUNDS.maxPitchDown,
              Math.max(0.05, Number((pt.pitch - curr.pitch).toFixed(4)))
            ),
            maxIrisDown: Math.min(
              MAX_CALIBRATION_BOUNDS.maxIrisDown,
              Math.max(0.1, Number((pt.irisY - curr.irisY).toFixed(4)))
            ),
            maxLookDown: Math.min(
              MAX_CALIBRATION_BOUNDS.maxLookDown,
              Math.max(0.32, Number(pt.lookDown.toFixed(4)))
            ),
          },
        };
        setCalibMsg("Bottom screen edge calibrated — reading the bottom UI won't false-flag.");
      } else if (kind === "side") {
        next = {
          ...curr,
          bounds: {
            ...prevBounds,
            userCalibrated: true,
            maxYawSide: Math.min(
              MAX_CALIBRATION_BOUNDS.maxYawSide,
              Math.max(0.08, Number(Math.abs(pt.yaw - curr.yaw).toFixed(4)))
            ),
            maxIrisSide: Math.min(
              MAX_CALIBRATION_BOUNDS.maxIrisSide,
              Math.max(0.1, Number(Math.abs(pt.irisX - curr.irisX).toFixed(4)))
            ),
            maxLookSide: Math.min(
              MAX_CALIBRATION_BOUNDS.maxLookSide,
              Math.max(0.34, Number(pt.lookSide.toFixed(4)))
            ),
          },
        };
        setCalibMsg("Side screen edge calibrated (clamped to valid display bounds).");
      }
      saveBaseline(next);
      setCalibCenter(next);
    } finally {
      setCalibBusy(false);
    }
  }

  async function start() {
    if (devices !== "ok") {
      setError("Working camera and microphone are required to begin.");
      return;
    }
    const photo = baselinePhoto || capturePhoto();
    if (!photo) {
      setError("Could not capture verification photo yet. Wait a second and retry.");
      return;
    }

    setError("");
    setBusy(true);
    try {
      await document.documentElement.requestFullscreen?.().catch(() => {});
      await navigator.keyboard?.lock?.(["Escape", "Tab"]).catch(() => {});

      let targetId = interviewId;
      if (!targetId) {
        const interview = await api(`/api/interviews/from-application/${applicationId}`, {
          method: "POST",
        });
        targetId = interview._id;
      }

      await api(`/api/interviews/${targetId}/proctor`, {
        method: "POST",
        body: {
          enabled: true,
          liveState: { active: false, resetSession: true },
          snapshot: {
            kind: "baseline",
            detail: "Pre-interview verification photo",
            image: photo,
          },
        },
      });

      stopDevices();
      navigate(`/interview/${targetId}${isTest ? "?test=1" : ""}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (isMobile) {
    return <DesktopRequired title="Switch to a laptop or desktop to take this interview" />;
  }

  if (error && !meta)
    return (
      <div className="page">
        <div className="error">{error}</div>
        <Link className="btn ghost" to="/dashboard">Back to dashboard</Link>
      </div>
    );
  if (!meta) return <p className="muted center">Loading setup...</p>;

  return (
    <div className="page page-wide">
      <header className="topbar sticky-nav">
        <span className="brand-link">
          <VerityLogo size={26} />
          <span className="brand">Verity</span>
        </span>
        <Link className="btn ghost small-btn" to="/dashboard">← Back to dashboard</Link>
      </header>

      <div className="card glass-card instructions-modal stack">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div className="round-title" style={{ marginTop: 0 }}>Interview Consent &amp; Setup</div>
            <h2 style={{ margin: "0 0 4px" }}>{meta.title}</h2>
            <div className="muted">{meta.subtitle}</div>
          </div>
          {meta.rounds?.length > 0 && (
            <div className="chips" style={{ margin: 0 }}>
              {meta.rounds.map((r) => (
                <span className="tag" key={r}>{ROUND_LABEL[r] || r}</span>
              ))}
              {meta.mode && <span className="tag">{meta.mode}</span>}
            </div>
          )}
        </div>

        {meta.blocked ? (
          <div className="error" style={{ marginBottom: 0 }}>
            {interviewId
              ? "This interview session has already completed."
              : "Your résumé did not meet the cutoff for this role, so the interview is not available."}
          </div>
        ) : (
          <>
            <div className="lobby-callout">
              <strong style={{ display: "block", marginBottom: 6 }}>Strict Exam Protocols</strong>
              <ol className="rules">
                <li><strong>Voice-only mode:</strong> Questions are answered aloud cleanly; typing is disabled during live interviews.</li>
                <li><strong>Live camera &amp; audio required:</strong> If video or mic disconnects, the interview pauses immediately until restored.</li>
                <li><strong>Locked fullscreen:</strong> Switching tabs, leaving fullscreen, or moving away from the interview window triggers a violation strike and auto-submits after 3 violations.</li>
                <li><strong>Verification photos:</strong> One reference photo is captured now, plus periodic integrity snapshots during the session for recruiter review.</li>
              </ol>
            </div>

            <div className="lobby-grid">
              <div className="stack" style={{ gap: 10 }}>
                <strong style={{ display: "block" }}>Automatic Camera &amp; Mic Check</strong>
                <div className="chips" style={{ margin: 0 }}>
                  <span className={`chip ${videoOk ? "ok" : devices === "checking" ? "accent" : "warn"}`}>
                    Camera: {videoOk ? "Live" : devices === "checking" ? "Checking..." : "Unavailable"}
                  </span>
                  <span className={`chip ${audioOk ? "ok" : devices === "checking" ? "accent" : "warn"}`}>
                    Microphone: {audioOk ? "Live" : devices === "checking" ? "Checking..." : "Unavailable"}
                  </span>
                </div>
                <video ref={videoRef} className="preview" autoPlay muted playsInline />
                <div className="meter">
                  <span style={{ width: `${level}%` }} />
                </div>
                {devices === "blocked" && (
                  <div className="error" style={{ marginBottom: 0 }}>
                    Camera and microphone access are mandatory. Allow both in your browser bar and retry.
                  </div>
                )}
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn ghost small-btn" onClick={checkDevices}>
                    Re-check camera &amp; mic
                  </button>
                  <button
                    type="button"
                    className="btn ghost small-btn"
                    disabled={devices !== "ok" || calibBusy}
                    onClick={() => calibrateScreenBound("center")}
                  >
                    Set Center
                  </button>
                  <button
                    type="button"
                    className="btn ghost small-btn"
                    disabled={devices !== "ok" || calibBusy}
                    onClick={() => calibrateScreenBound("bottom")}
                    title="Look directly at this button near the bottom of your screen and click"
                  >
                    Calibrate Bottom Edge
                  </button>
                  <button
                    type="button"
                    className="btn ghost small-btn"
                    disabled={devices !== "ok" || calibBusy}
                    onClick={() => calibrateScreenBound("side")}
                    title="Look toward the left/right edge of your screen and click"
                  >
                    Calibrate Side Edge
                  </button>
                </div>
                {calibMsg && <p className="muted small" style={{ margin: 0, color: "var(--ok)" }}>{calibMsg}</p>}
              </div>

              <div className="stack" style={{ gap: 12 }}>
                <strong style={{ display: "block" }}>Pre-Interview Verification Photo</strong>
                {baselinePhoto ? (
                  <img
                    src={baselinePhoto}
                    alt="Pre-interview verification capture"
                    className="preview"
                    style={{ transform: "scaleX(-1)" }}
                  />
                ) : (
                  <div className="preview" style={{ display: "grid", placeItems: "center", transform: "none" }}>
                    <span className="muted small">Waiting for camera frame...</span>
                  </div>
                )}
                <p className="muted small" style={{ margin: 0 }}>
                  Center your face clearly in frame before clicking Start.
                </p>
                <div>
                  <button
                    type="button"
                    className="btn ghost small-btn"
                    disabled={devices !== "ok"}
                    onClick={capturePhoto}
                  >
                    Retake verification photo
                  </button>
                </div>
              </div>
            </div>

            <div className="preflight-list" aria-label="Pre-interview readiness checklist">
              <div className={`preflight-step ${videoOk ? "done" : devices === "checking" ? "checking" : ""}`}>
                <span>{videoOk ? "✓" : "1."}</span>
                <span>Camera Feed</span>
              </div>
              <div className={`preflight-step ${audioOk ? "done" : devices === "checking" ? "checking" : ""}`}>
                <span>{audioOk ? "✓" : "2."}</span>
                <span>Microphone</span>
              </div>
              <div className={`preflight-step ${baselinePhoto ? "done" : devices === "ok" ? "checking" : ""}`}>
                <span>{baselinePhoto ? "✓" : "3."}</span>
                <span>Baseline Photo</span>
              </div>
              <div className={`preflight-step ${agree && videoOk && audioOk && baselinePhoto ? "done" : ""}`}>
                <span>{agree && videoOk && audioOk && baselinePhoto ? "✓" : "4."}</span>
                <span>Consent Ready</span>
              </div>
            </div>

            <div className="lobby-confirm-bar">
              <label className="check-row">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span className="muted small">
                  I consent to locked fullscreen mode, live camera/microphone monitoring, and verification snapshots shared with the hiring team.
                </span>
              </label>
              {error && <div className="error" style={{ margin: 0 }}>{error}</div>}
              <button
                className={`btn ${agree && devices === "ok" && baselinePhoto ? "preflight-cta-ready" : ""}`}
                disabled={!agree || busy || devices !== "ok" || !baselinePhoto}
                onClick={start}
              >
                {busy ? "Preparing your questions..." : "Confirm & Start Interview →"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
