import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, fetchBlob } from "../api";
import VerityLogo from "../components/Logo";
import DesktopRequired from "../components/DesktopRequired";
import { useIsMobile } from "../utils/device";
import {
  captureCenteredFaceSnapshot,
  checkFaceInGuideBox,
  getSavedBaseline,
  sampleVideoGazeMetrics,
  saveBaseline,
  TEST_CALIBRATION_TTL_MS,
} from "../utils/proctor";
import ScreenCalibrator from "../components/ScreenCalibrator";

const ROUND_LABEL = { hr: "HR", technical: "Technical", behavioral: "Behavioral" };

const PROTOCOL_ITEMS = [
  {
    title: "Voice & Technical Scratchpad",
    desc: "Answer aloud naturally; coding scratchpad opens automatically for technical prompts.",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </svg>
    ),
  },
  {
    title: "Camera, Gaze & Lip-Sync Active",
    desc: "Webcam, microphone, eyeball gaze, and lip-sync verification run continuously.",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
        <rect x="2" y="6" width="14" height="12" rx="2" />
      </svg>
    ),
  },
  {
    title: "Entire-Screen & Fullscreen Lock",
    desc: "Share your full monitor in fullscreen; leaving or switching apps logs strikes (3 max).",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    ),
  },
];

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

  const [meta, setMeta] = useState(null);
  const [devices, setDevices] = useState("checking"); // checking | ok | blocked
  const [audioOk, setAudioOk] = useState(false);
  const [videoOk, setVideoOk] = useState(false);
  const [level, setLevel] = useState(0);
  const [baselinePhoto, setBaselinePhoto] = useState("");
  const [calibCenter, setCalibCenter] = useState(() => getSavedBaseline());
  const [sessionCalibrated, setSessionCalibrated] = useState(false);
  const [calibOpen, setCalibOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const [capturingPhoto, setCapturingPhoto] = useState(false);
  const [faceGuide, setFaceGuide] = useState({ ready: false, error: "Place your face inside the box." });
  const [photoHint, setPhotoHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(1); // 1: Consent popup, 2: Highlighted ID Photo, 3: Calibration popup, 4: Launch popup

  function isLaptopCalibrated() {
    if (!calibCenter?.bounds?.userCalibrated || !calibCenter?.bounds?.eyeballCalibrated) return false;
    const sw = typeof window !== "undefined" ? window.screen?.width || window.innerWidth : 0;
    const sh = typeof window !== "undefined" ? window.screen?.height || window.innerHeight : 0;
    if (calibCenter?.screenMeta?.width && sw && Math.abs(calibCenter.screenMeta.width - sw) > 40) return false;
    if (calibCenter?.screenMeta?.height && sh && Math.abs(calibCenter.screenMeta.height - sh) > 40) return false;
    if (sessionCalibrated) return true;
    // Test Mode reuses calibration for up to 2 hours; real company interviews always require a fresh calibration.
    if (isTest && calibCenter?.calibratedAt && (calibCenter?.calibV || 0) >= 2) {
      const age = Date.now() - calibCenter.calibratedAt;
      return age >= 0 && age < TEST_CALIBRATION_TTL_MS;
    }
    return false;
  }

  const calibrated = isLaptopCalibrated();

  const stopDevices = useCallback(() => {
    clearTimeout(snapTimerRef.current);
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  const capturePhoto = useCallback(async () => {
    if (!agree || capturingPhoto || devices !== "ok") return "";
    setCapturingPhoto(true);
    setPhotoHint("");
    setError("");
    try {
      const res = await captureCenteredFaceSnapshot(videoRef.current);
      if (!res.ok) {
        setPhotoHint(res.error);
        return "";
      }
      setBaselinePhoto(res.image);
      return res.image;
    } finally {
      setCapturingPhoto(false);
    }
  }, [agree, capturingPhoto, devices]);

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
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setLevel(Math.min(100, Math.round(avg * 2.4)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();

      setDevices("ok");
      // Warm up gaze baseline defaults without taking any photo before explicit consent
      snapTimerRef.current = setTimeout(async () => {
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
  }, [stopDevices]);

  useEffect(() => {
    if (isMobile) return;
    if (interviewId) {
      api(`/api/interviews/${interviewId}`)
        .then((iv) =>
          setMeta({
            title: iv.role,
            subtitle: isTest ? "Proctoring & Voice Test Bench" : "Interview Session",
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
            jobId: app.job?._id,
            title: app.job?.title,
            subtitle: app.job?.company,
            rounds: app.job?.interview?.rounds || [],
            mode: app.job?.interview?.mode,
            sebRequired: Boolean(app.sebRequired || app.job?.sebRequired),
            sebDetected: Boolean(app.sebDetected),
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

  // Real-time head-in-box gate while capturing ID photo in Step 2
  useEffect(() => {
    if (step !== 2 || baselinePhoto || devices !== "ok") return;
    let active = true;
    const poll = async () => {
      if (!active || !videoRef.current) return;
      const res = await checkFaceInGuideBox(videoRef.current);
      if (active) setFaceGuide(res);
    };
    poll();
    const timer = setInterval(poll, 320);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [step, baselinePhoto, devices]);

  async function downloadSebConfig() {
    if (!meta?.jobId) return;
    try {
      const qs = applicationId ? `?applicationId=${encodeURIComponent(applicationId)}` : "";
      const blob = await fetchBlob(`/api/jobs/${meta.jobId}/seb-config${qs}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `verity-${(meta.title || "interview").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.seb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setError(err.message);
    }
  }

  async function start() {
    if (meta?.sebRequired && !meta?.sebDetected) {
      setError("This role requires opening the interview inside Safe Exam Browser (SEB).");
      return;
    }
    if (devices !== "ok") {
      setError("Working camera and microphone are required to begin.");
      return;
    }
    if (!agree) {
      setStep(1);
      return;
    }
    if (!baselinePhoto) {
      setStep(2);
      return;
    }
    if (!calibrated) {
      setStep(3);
      setCalibOpen(true);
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
          calibrated: true,
          liveState: { active: false, resetSession: true },
          snapshot: {
            kind: "baseline",
            detail: "Pre-interview verification photo",
            image: baselinePhoto,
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

  if (error && !meta) {
    return (
      <div className="lobby-shell">
        <div className="error">{error}</div>
        <Link className="btn ghost" to="/dashboard">Back to dashboard</Link>
      </div>
    );
  }
  if (!meta) return <p className="muted center">Preparing green room...</p>;

  const sebSatisfied = !(meta.sebRequired && !meta.sebDetected);
  const canStart = agree && !busy && devices === "ok" && Boolean(baselinePhoto) && calibrated && sebSatisfied;
  const micNorm = Math.min(1, level / 75).toFixed(2);
  const screenDims = calibCenter?.screenMeta?.width
    ? `${calibCenter.screenMeta.width}×${calibCenter.screenMeta.height}`
    : typeof window !== "undefined"
    ? `${window.screen?.width || window.innerWidth}×${window.screen?.height || window.innerHeight}`
    : "";

  const step1Done = agree && devices === "ok" && sebSatisfied;
  const step2Done = step1Done && Boolean(baselinePhoto);
  const step3Done = step2Done && calibrated;
  const wizardSteps = [
    { id: 1, label: "Consent", done: step1Done, unlocked: true },
    { id: 2, label: "ID Photo", done: step2Done, unlocked: step1Done },
    { id: 3, label: "Calibrate", done: step3Done, unlocked: step2Done },
    { id: 4, label: "Launch", done: false, unlocked: step3Done },
  ];

  const renderWizardHeader = () => (
    <div className="lobby-wizard-head">
      <div>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <span className="kicker" style={{ margin: 0 }}>
            {isTest ? "Proctoring Test Bench" : "Interview Setup"} · Step {step} of 4
          </span>
          {meta.mode && <span className="tag" style={{ textTransform: "capitalize" }}>{meta.mode}</span>}
        </div>
        <h2 style={{ margin: "0 0 4px", fontSize: "1.32rem" }}>{meta.title}</h2>
        <div className="row" style={{ alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="muted small" style={{ margin: 0 }}>{meta.subtitle}</span>
          {meta.rounds?.map((r) => (
            <span className="tag" key={r}>{ROUND_LABEL[r] || r}</span>
          ))}
        </div>
      </div>

      <div className="lobby-progress-track" aria-hidden="true">
        <div className="lobby-progress-fill" style={{ width: `${step * 25}%` }} />
      </div>

      <div className="lobby-stepper" role="tablist" aria-label="Setup steps">
        {wizardSteps.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={step === s.id}
            disabled={!s.unlocked}
            onClick={() => {
              if (s.unlocked) {
                setError("");
                setStep(s.id);
              }
            }}
            className={`lobby-step-pill ${step === s.id ? "active" : s.done ? "done" : ""} ${
              s.unlocked ? "clickable" : ""
            }`}
          >
            <span className="lobby-step-num">{s.done && step !== s.id ? "✓" : s.id}</span>
            <span>{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="lobby-shell">
      <header className="lobby-topbar">
        <span className="brand-link">
          <VerityLogo size={26} />
          <span className="brand">Verity</span>
          <span className="chip accent" style={{ marginLeft: 4 }}>Green Room</span>
        </span>
        <Link className="btn ghost small-btn" to="/dashboard">← Back to dashboard</Link>
      </header>

      {meta.blocked ? (
        <div className="lobby-brief-card">
          <h2 style={{ margin: 0 }}>{meta.title}</h2>
          <div className="error" style={{ margin: 0 }}>
            {interviewId
              ? "This interview session has already completed."
              : "Your résumé did not meet the cutoff for this role, so the interview is unavailable."}
          </div>
          <div>
            <Link className="btn ghost" to="/dashboard">Return to Dashboard</Link>
          </div>
        </div>
      ) : (
        <div className="lobby-studio-stage">
          {/* Backdrop blurs everything outside the highlighted focus element */}
          {!calibOpen && <div className="lobby-spotlight-backdrop" aria-hidden="true" />}

          {/* Persistent Live Camera Stage (Highlighted above blur during Step 2!) */}
          <div className={`lobby-cam-spotlight-wrap ${step === 2 && !calibOpen ? "highlighted" : ""}`}>
            <div className="lobby-cam-stage">
              <video ref={videoRef} className="lobby-cam-video" autoPlay muted playsInline />

              <div className="gaze-reticle" aria-hidden="true">
                <span className="reticle-corner reticle-tl" />
                <span className="reticle-corner reticle-tr" />
                <span className="reticle-corner reticle-bl" />
                <span className="reticle-corner reticle-br" />
              </div>

              {step === 2 && !baselinePhoto && (
                <div
                  className={`lobby-face-guide ${faceGuide.ready ? "ready" : photoHint ? "warn" : ""}`}
                  aria-hidden="true"
                >
                  <span className="lobby-face-guide-pill">
                    {faceGuide.ready ? "✓ " : ""}{faceGuide.error}
                  </span>
                </div>
              )}

              <div className="lobby-cam-overlay-top">
                <span className="lobby-glass-pill">
                  <span
                    className={`status-dot ${
                      videoOk ? "dot-ok" : devices === "checking" ? "dot-pulse" : "dot-warn"
                    }`}
                  />
                  {videoOk ? "Camera Live" : devices === "checking" ? "Connecting camera..." : "Camera Blocked"}
                </span>

                {baselinePhoto && (
                  <button
                    type="button"
                    className="lobby-ref-badge"
                    disabled={devices !== "ok" || capturingPhoto}
                    onClick={() => {
                      setBaselinePhoto("");
                      setStep(2);
                    }}
                    title="Click to retake ID portrait"
                  >
                    <img src={baselinePhoto} alt="ID verification" className="lobby-ref-thumb" />
                    <div style={{ textAlign: "left", paddingRight: 4 }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, lineHeight: 1.2 }}>ID Photo Ready</div>
                      <div style={{ fontSize: "0.66rem", color: "#94a3b8" }}>Tap to retake</div>
                    </div>
                  </button>
                )}
              </div>

              <div className="lobby-cam-hud">
                <div className="row" style={{ alignItems: "center", gap: 10 }}>
                  <div className="mic-eq-bars" style={{ "--mic-lvl": micNorm }} aria-label="Microphone level">
                    <span /><span /><span /><span /><span /><span /><span />
                  </div>
                  <span style={{ color: "#e2e8f0", fontSize: "0.78rem", fontWeight: 600 }}>
                    {audioOk
                      ? level > 10
                        ? "Mic live · voice detected"
                        : "Mic live · speak briefly"
                      : devices === "checking"
                      ? "Checking mic..."
                      : "Mic unavailable"}
                  </span>
                </div>
                <button type="button" className="lobby-hud-btn" onClick={checkDevices}>
                  Re-check devices
                </button>
              </div>
            </div>

            {/* Step 2 Spotlight Dock directly beneath the highlighted camera */}
            {step === 2 && !calibOpen && (
              <div className="lobby-spotlight-dock" role="dialog" aria-label="Step 2: Capture ID Photo">
                <div className="row" style={{ alignItems: "center", gap: 12, flex: 1, minWidth: 220 }}>
                  {baselinePhoto && (
                    <img
                      src={baselinePhoto}
                      alt="Captured ID"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        objectFit: "cover",
                        transform: "scaleX(-1)",
                        border: "2px solid #059669",
                      }}
                    />
                  )}
                  <div>
                    <div className="kicker" style={{ margin: "0 0 2px" }}>Step 2 of 4 · Face ID Portrait</div>
                    <strong style={{ fontSize: "0.94rem", color: "var(--text)" }}>
                      {baselinePhoto
                        ? "✓ Portrait captured clearly"
                        : faceGuide.ready
                        ? "✓ Face centered — click Capture"
                        : faceGuide.error}
                    </strong>
                    {photoHint && (
                      <div style={{ fontSize: "0.78rem", color: "var(--danger)", marginTop: 2 }}>{photoHint}</div>
                    )}
                  </div>
                </div>

                <div className="lobby-step-actions" style={{ marginTop: 0 }}>
                  <button type="button" className="btn ghost" onClick={() => setStep(1)}>
                    ← Back
                  </button>
                  {!baselinePhoto ? (
                    <button
                      type="button"
                      className={`btn ${faceGuide.ready ? "preflight-cta-ready" : ""}`}
                      disabled={devices !== "ok" || capturingPhoto || !faceGuide.ready}
                      onClick={capturePhoto}
                    >
                      {capturingPhoto ? "Capturing..." : "Capture ID Photo →"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={capturingPhoto}
                        onClick={() => {
                          setBaselinePhoto("");
                          setPhotoHint("");
                        }}
                      >
                        Retake
                      </button>
                      <button
                        type="button"
                        className="btn preflight-cta-ready"
                        onClick={() => {
                          setError("");
                          setStep(3);
                          if (!calibrated) setCalibOpen(true);
                        }}
                      >
                        Next: Calibrate →
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step 1, Step 3 (when popup closed), and Step 4 render as focused center popups over the blurred stage */}
          {step === 1 && !calibOpen && (
            <div className="lobby-focus-modal" role="dialog" aria-modal="true" aria-label="Step 1: Briefing & Consent">
              {renderWizardHeader()}

              {devices === "blocked" && (
                <div className="error" style={{ margin: 0 }}>
                  Camera and microphone access are required. Allow both in your browser bar, then click Re-check.
                </div>
              )}

              {meta.sebRequired && (
                <div
                  className={meta.sebDetected ? "ok-box row" : "lobby-callout stack"}
                  style={{ justifyContent: "space-between", alignItems: "center", gap: 10 }}
                >
                  {meta.sebDetected ? (
                    <span style={{ fontSize: "0.86rem" }}>
                      <strong>✓ Safe Exam Browser Verified</strong> — Kiosk lockdown active.
                    </span>
                  ) : (
                    <>
                      <div>
                        <strong style={{ display: "block", fontSize: "0.9rem", marginBottom: 3 }}>
                          Safe Exam Browser (SEB) Required
                        </strong>
                        <p className="muted small" style={{ margin: 0 }}>
                          Install free{" "}
                          <a href="https://safeexambrowser.org/download_en.html" target="_blank" rel="noreferrer">
                            Safe Exam Browser
                          </a>{" "}
                          then open the `.seb` file below.
                        </p>
                      </div>
                      <button type="button" className="btn small-btn" onClick={downloadSebConfig}>
                        Download .seb
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="lobby-protocol-list">
                {PROTOCOL_ITEMS.map((item) => (
                  <div className="lobby-protocol-item" key={item.title}>
                    <div className="lobby-protocol-icon">{item.icon}</div>
                    <div>
                      <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--text)" }}>{item.title}</div>
                      <div className="muted small" style={{ margin: 0, lineHeight: 1.4 }}>{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <label className={`lobby-consent-box ${agree ? "checked" : ""}`}>
                <input
                  type="checkbox"
                  checked={agree}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAgree(checked);
                    if (!checked) {
                      setBaselinePhoto("");
                      setStep(1);
                    }
                  }}
                />
                <span className="muted small" style={{ margin: 0, lineHeight: 1.45, color: agree ? "var(--text)" : "var(--muted)" }}>
                  I consent to fullscreen &amp; entire-screen sharing, eyeball gaze + lip-sync monitoring, active camera/mic recording, and integrity snapshots.
                </span>
              </label>

              {error && <div className="error" style={{ margin: 0 }}>{error}</div>}

              <div className="lobby-step-actions">
                {devices === "blocked" && (
                  <button type="button" className="btn ghost" onClick={checkDevices}>
                    Re-check Devices
                  </button>
                )}
                <button
                  type="button"
                  className={`btn lobby-start-btn ${step1Done ? "preflight-cta-ready" : ""}`}
                  disabled={!step1Done}
                  onClick={() => {
                    setError("");
                    setStep(2);
                  }}
                >
                  {!sebSatisfied
                    ? "Open in Safe Exam Browser First"
                    : devices !== "ok"
                    ? "Allow Camera & Mic to Continue"
                    : !agree
                    ? "Accept Consent to Continue"
                    : "Next: Capture ID Photo →"}
                </button>
              </div>
            </div>
          )}

          {step === 3 && !calibOpen && (
            <div className="lobby-focus-modal" role="dialog" aria-modal="true" aria-label="Step 3: Calibration">
              {renderWizardHeader()}

              <div className={`lobby-calib-card ${calibrated ? "done" : "needed"}`}>
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <strong style={{ fontSize: "0.95rem" }}>
                      {calibrated ? "✓ Eyeball & Screen Calibrated" : "4-Dot Display Lock Required"}
                    </strong>
                    {screenDims && <span className="tag">{screenDims}</span>}
                  </div>
                  <p className="muted small" style={{ margin: 0, lineHeight: 1.45 }}>
                    {calibrated
                      ? isTest && !sessionCalibrated
                        ? "Using your recent Test Mode calibration (cached for 2 hours). Ready to continue or re-calibrate."
                        : "Your center focus and screen bounds are locked for this session."
                      : "Takes ~6 seconds: click 4 screen edge dots so only real off-screen glances trigger alerts."}
                  </p>
                </div>
              </div>

              {error && <div className="error" style={{ margin: 0 }}>{error}</div>}

              <div className="lobby-step-actions">
                <button type="button" className="btn ghost" onClick={() => setStep(2)}>
                  ← Back
                </button>
                {!calibrated ? (
                  <button
                    type="button"
                    className="btn lobby-start-btn preflight-cta-ready"
                    disabled={devices !== "ok"}
                    onClick={() => setCalibOpen(true)}
                  >
                    Start 6-Second Calibration →
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={devices !== "ok"}
                      onClick={() => setCalibOpen(true)}
                    >
                      Re-calibrate
                    </button>
                    <button
                      type="button"
                      className="btn lobby-start-btn preflight-cta-ready"
                      onClick={() => {
                        setError("");
                        setStep(4);
                      }}
                    >
                      Next: Final Check →
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {step === 4 && !calibOpen && (
            <div className="lobby-focus-modal" role="dialog" aria-modal="true" aria-label="Step 4: Ready to Launch">
              {renderWizardHeader()}

              <div className="lobby-launch-list">
                <div className="lobby-launch-item">
                  <span>Camera &amp; Microphone</span>
                  <span>✓ Live &amp; Ready</span>
                </div>
                <div className="lobby-launch-item">
                  <span>Proctoring Consent</span>
                  <span>✓ Accepted</span>
                </div>
                <div className="lobby-launch-item">
                  <span>Centered ID Portrait</span>
                  <span>✓ Verified</span>
                </div>
                <div className="lobby-launch-item">
                  <span>Eyeball &amp; {screenDims || "Display"} Calibration</span>
                  <span>✓ Locked</span>
                </div>
              </div>

              <p className="muted small" style={{ margin: 0 }}>
                Clicking Start enters fullscreen and asks you to share your <strong>Entire Screen</strong>.
              </p>

              {error && <div className="error" style={{ margin: 0 }}>{error}</div>}

              <div className="lobby-step-actions">
                <button type="button" className="btn ghost" disabled={busy} onClick={() => setStep(3)}>
                  ← Back
                </button>
                <button
                  type="button"
                  className={`btn lobby-start-btn ${canStart ? "preflight-cta-ready" : ""}`}
                  disabled={!canStart}
                  onClick={start}
                >
                  {busy ? "Preparing interview..." : "Confirm & Start Interview →"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ScreenCalibrator
        open={calibOpen}
        videoEl={videoRef.current}
        onClose={() => setCalibOpen(false)}
        onSaved={(next) => {
          setCalibCenter(next);
          setSessionCalibrated(true);
          setError("");
          setStep(4);
        }}
      />
    </div>
  );
}
