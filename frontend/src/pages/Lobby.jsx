import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, fetchBlob } from "../api";
import VerityLogo from "../components/Logo";
import DesktopRequired from "../components/DesktopRequired";
import { useIsMobile } from "../utils/device";
import {
  captureCenteredFaceSnapshot,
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
    title: "Continuous Camera & Mic",
    desc: "Webcam and audio must stay active; disconnecting either pauses your session.",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
        <rect x="2" y="6" width="14" height="12" rx="2" />
      </svg>
    ),
  },
  {
    title: "Entire-Screen & Fullscreen Lock",
    desc: "Requires sharing your full monitor in fullscreen; switching away logs strikes (3 max).",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    ),
  },
  {
    title: "Periodic Integrity Captures",
    desc: "Baseline portrait plus periodic webcam and screen captures shared with the hiring team.",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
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
  const [photoHint, setPhotoHint] = useState("");
  const [consentHighlight, setConsentHighlight] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(1); // 1: Consent, 2: ID Photo, 3: Calibration, 4: Launch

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
    if (!agree) {
      setPhotoHint("Accept the interview consent checkbox first before capturing your ID photo.");
      setConsentHighlight(true);
      setTimeout(() => setConsentHighlight(false), 1800);
      return "";
    }
    if (capturingPhoto || devices !== "ok") return "";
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
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let lastMeterAt = 0;
      const tick = (now = 0) => {
        if (now - lastMeterAt >= 85) {
          lastMeterAt = now;
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setLevel(Math.min(100, Math.round(avg * 2.6)));
        }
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
      setError("This role requires opening the interview inside Safe Exam Browser (SEB). Download the free .seb file first.");
      return;
    }
    if (devices !== "ok") {
      setError("Working camera and microphone are required to begin.");
      return;
    }
    if (!calibrated) {
      setError("");
      setCalibOpen(true);
      return;
    }
    if (!agree) {
      setError("Please check the consent box first.");
      setConsentHighlight(true);
      setTimeout(() => setConsentHighlight(false), 1800);
      return;
    }
    if (!baselinePhoto) {
      setError("Center your face in the frame box and click Capture ID Photo before starting.");
      return;
    }
    const photo = baselinePhoto;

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

  if (error && !meta) {
    return (
      <div className="lobby-shell">
        <div className="error">{error}</div>
        <Link className="btn ghost" to="/dashboard">Back to dashboard</Link>
      </div>
    );
  }
  if (!meta) return <p className="muted center">Preparing green room...</p>;

  const canStart =
    agree &&
    !busy &&
    devices === "ok" &&
    Boolean(baselinePhoto) &&
    calibrated &&
    !(meta.sebRequired && !meta.sebDetected);
  const micNorm = Math.min(1, level / 75).toFixed(2);
  const screenDims = calibCenter?.screenMeta?.width
    ? `${calibCenter.screenMeta.width}×${calibCenter.screenMeta.height}`
    : typeof window !== "undefined"
    ? `${window.screen?.width || window.innerWidth}×${window.screen?.height || window.innerHeight}`
    : "";
  const sebSatisfied = !(meta.sebRequired && !meta.sebDetected);
  const step1Done = agree && devices === "ok" && sebSatisfied;
  const step2Done = step1Done && Boolean(baselinePhoto);
  const step3Done = step2Done && calibrated;
  const wizardSteps = [
    { id: 1, label: "Consent", done: step1Done, unlocked: true },
    { id: 2, label: "ID Photo", done: step2Done, unlocked: step1Done },
    { id: 3, label: "Calibrate", done: step3Done, unlocked: step2Done },
    { id: 4, label: "Launch", done: false, unlocked: step3Done },
  ];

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
        <div className="lobby-split">
          {/* LEFT: Live Hardware Green Room */}
          <div className="lobby-stage-col">
            <div className="lobby-cam-stage">
              <video ref={videoRef} className="lobby-cam-video" autoPlay muted playsInline />

              <div className="gaze-reticle" aria-hidden="true">
                <span className="reticle-corner reticle-tl" />
                <span className="reticle-corner reticle-tr" />
                <span className="reticle-corner reticle-bl" />
                <span className="reticle-corner reticle-br" />
              </div>

              {step === 2 && !baselinePhoto && (
                <div className={`lobby-face-guide ${photoHint ? "warn" : ""}`} aria-hidden="true">
                  <span className="lobby-face-guide-pill">
                    Align your face inside this box &amp; click Capture ID Photo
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
                  {videoOk
                    ? "Camera Live"
                    : devices === "checking"
                    ? "Connecting camera..."
                    : "Camera Blocked"}
                </span>

                {(baselinePhoto || step === 2) && (
                  <button
                    type="button"
                    className="lobby-ref-badge"
                    disabled={devices !== "ok" || capturingPhoto}
                    onClick={capturePhoto}
                    title={baselinePhoto ? "Click to retake ID portrait" : "Center face and click to capture ID portrait"}
                  >
                    {baselinePhoto ? (
                      <img src={baselinePhoto} alt="ID verification" className="lobby-ref-thumb" />
                    ) : (
                      <div
                        className="lobby-ref-thumb"
                        style={{
                          display: "grid",
                          placeItems: "center",
                          background: "rgba(255,255,255,0.08)",
                          transform: "none",
                          fontSize: "0.7rem",
                        }}
                      >
                        ID
                      </div>
                    )}
                    <div style={{ textAlign: "left", paddingRight: 4 }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, lineHeight: 1.2 }}>
                        {capturingPhoto
                          ? "Checking alignment..."
                          : baselinePhoto
                          ? "ID Photo Ready"
                          : "Center & Capture"}
                      </div>
                      <div style={{ fontSize: "0.66rem", color: "#94a3b8" }}>
                        {baselinePhoto ? "Tap to retake" : "Tap to snap"}
                      </div>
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
                        ? "Voice detected"
                        : "Speak briefly to test mic"
                      : devices === "checking"
                      ? "Checking mic..."
                      : "Mic unavailable"}
                  </span>
                </div>

                <div className="row" style={{ gap: 6 }}>
                  {step === 2 && (
                    <button
                      type="button"
                      className={`lobby-hud-btn ${!baselinePhoto ? "primary" : ""}`}
                      disabled={devices !== "ok" || capturingPhoto}
                      onClick={capturePhoto}
                    >
                      {capturingPhoto ? "Verifying..." : baselinePhoto ? "Retake ID" : "Capture ID Photo"}
                    </button>
                  )}
                  <button type="button" className="lobby-hud-btn" onClick={checkDevices}>
                    Re-check
                  </button>
                </div>
              </div>
            </div>

            {devices === "blocked" && (
              <div className="error" style={{ margin: 0 }}>
                Camera and microphone access are required. Allow both in your browser address bar, then click Re-check.
              </div>
            )}

            <div className="lobby-checks-row" aria-label="System readiness">
              <div className={`lobby-check-pill ${videoOk ? "ok" : ""}`}>
                <span>{videoOk ? "✓" : "○"}</span>
                <span>Camera</span>
              </div>
              <div className={`lobby-check-pill ${audioOk ? "ok" : ""}`}>
                <span>{audioOk ? "✓" : "○"}</span>
                <span>Mic</span>
              </div>
              <div className={`lobby-check-pill ${baselinePhoto ? "ok" : ""}`}>
                <span>{baselinePhoto ? "✓" : "○"}</span>
                <span>ID Photo</span>
              </div>
              <div className={`lobby-check-pill ${calibrated ? "ok" : ""}`}>
                <span>{calibrated ? "✓" : "○"}</span>
                <span>Gaze</span>
              </div>
            </div>
          </div>

          {/* RIGHT: Guided 4-Step Wizard */}
          <div className="lobby-brief-card">
            <div className="lobby-wizard-head">
              <div>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <span className="kicker" style={{ margin: 0 }}>
                    {isTest ? "Proctoring Test Bench" : "Interview Setup"} · Step {step} of 4
                  </span>
                  {meta.mode && <span className="tag" style={{ textTransform: "capitalize" }}>{meta.mode}</span>}
                </div>
                <h2 style={{ margin: "0 0 4px", fontSize: "1.4rem" }}>{meta.title}</h2>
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
                    className={`lobby-step-pill ${
                      step === s.id ? "active" : s.done ? "done" : ""
                    } ${s.unlocked ? "clickable" : ""}`}
                  >
                    <span className="lobby-step-num">{s.done && step !== s.id ? "✓" : s.id}</span>
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {step === 1 && (
              <div className="lobby-step-body" key="step-1">
                <div>
                  <h3 className="lobby-step-title">Briefing &amp; Integrity Consent</h3>
                  <p className="muted small" style={{ margin: 0 }}>
                    Review how your voice and proctored session work, then confirm consent to proceed.
                  </p>
                </div>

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
                            (Windows/macOS), then open the `.seb` file below to launch this interview.
                          </p>
                        </div>
                        <button type="button" className="btn small-btn" onClick={downloadSebConfig}>
                          Download .seb File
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
                        <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--text)" }}>
                          {item.title}
                        </div>
                        <div className="muted small" style={{ margin: 0, lineHeight: 1.4 }}>
                          {item.desc}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <label className={`lobby-consent-box ${agree ? "checked" : ""} ${consentHighlight ? "pulse" : ""}`}>
                  <input
                    type="checkbox"
                    checked={agree}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAgree(checked);
                      if (checked) {
                        setPhotoHint("");
                      } else {
                        setBaselinePhoto("");
                        setStep(1);
                      }
                    }}
                  />
                  <span className="muted small" style={{ margin: 0, lineHeight: 1.45, color: agree ? "var(--text)" : "var(--muted)" }}>
                    I consent to fullscreen &amp; entire-screen monitoring, eyeball gaze + lip-sync tracking, active camera/mic recording, and integrity snapshots shared with the hiring team.
                  </span>
                </label>

                {error && <div className="error" style={{ margin: 0 }}>{error}</div>}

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
                    ? "Open in Safe Exam Browser to Continue →"
                    : devices !== "ok"
                    ? "Allow Camera & Mic to Continue →"
                    : !agree
                    ? "Accept Consent to Continue →"
                    : "Continue to ID Verification →"}
                </button>
              </div>
            )}

            {step === 2 && (
              <div className="lobby-step-body" key="step-2">
                <div>
                  <h3 className="lobby-step-title">Center &amp; Capture ID Photo</h3>
                  <p className="muted small" style={{ margin: 0 }}>
                    Look directly at your camera, fit your face inside the dashed box on the left, and capture a clear baseline portrait.
                  </p>
                </div>

                <div className="lobby-id-card">
                  {baselinePhoto ? (
                    <img src={baselinePhoto} alt="Captured ID portrait" className="lobby-id-thumb" />
                  ) : (
                    <div className="lobby-id-placeholder" aria-hidden="true">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                        <circle cx="12" cy="13" r="4" />
                      </svg>
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ display: "block", fontSize: "0.94rem", marginBottom: 4 }}>
                      {baselinePhoto ? "✓ Baseline Portrait Captured" : "Awaiting Centered Portrait"}
                    </strong>
                    <p className="muted small" style={{ margin: 0, lineHeight: 1.45 }}>
                      {baselinePhoto
                        ? "Your face is clearly verified. You can retake it or continue to calibration."
                        : "Keep good front lighting and avoid tilting away while clicking Capture."}
                    </p>
                  </div>
                </div>

                {photoHint && <div className="error" style={{ margin: 0 }}>{photoHint}</div>}
                {error && <div className="error" style={{ margin: 0 }}>{error}</div>}

                <div className="lobby-step-actions">
                  <button type="button" className="btn ghost" onClick={() => setStep(1)}>
                    ← Back
                  </button>
                  {!baselinePhoto ? (
                    <button
                      type="button"
                      className="btn lobby-start-btn"
                      disabled={devices !== "ok" || capturingPhoto}
                      onClick={capturePhoto}
                    >
                      {capturingPhoto ? "Verifying Alignment..." : "Capture Centered ID Photo →"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={capturingPhoto}
                        onClick={capturePhoto}
                      >
                        Retake
                      </button>
                      <button
                        type="button"
                        className="btn lobby-start-btn preflight-cta-ready"
                        onClick={() => {
                          setError("");
                          setStep(3);
                          if (!calibrated) setCalibOpen(true);
                        }}
                      >
                        Next: Eyeball Calibration →
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="lobby-step-body" key="step-3">
                <div>
                  <h3 className="lobby-step-title">Eyeball &amp; Display Calibration</h3>
                  <p className="muted small" style={{ margin: 0 }}>
                    Maps the true edges of your {screenDims || "laptop"} display so normal screen reading never triggers false gaze alerts.
                  </p>
                </div>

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
                        : "Takes ~6 seconds: click 4 corner/edge dots while keeping your head relaxed."}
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
                        Continue to Launch →
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="lobby-step-body" key="step-4">
                <div>
                  <h3 className="lobby-step-title">All Set — Enter Interview Room</h3>
                  <p className="muted small" style={{ margin: 0 }}>
                    Everything is verified. Clicking Start enters fullscreen and prompts you to share your Entire Screen.
                  </p>
                </div>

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
                    <span>Baseline ID Portrait</span>
                    <span>✓ Verified</span>
                  </div>
                  <div className="lobby-launch-item">
                    <span>Eyeball &amp; {screenDims || "Display"} Calibration</span>
                    <span>✓ Locked</span>
                  </div>
                </div>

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
                    {busy ? "Preparing your interview..." : "Confirm & Start Interview →"}
                  </button>
                </div>
              </div>
            )}
          </div>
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
