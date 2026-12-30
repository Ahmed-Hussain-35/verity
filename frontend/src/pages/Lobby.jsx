import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, fetchBlob } from "../api";
import VerityLogo from "../components/Logo";
import DesktopRequired from "../components/DesktopRequired";
import { useIsMobile } from "../utils/device";
import { captureCompressedSnapshot, getSavedBaseline, sampleVideoGazeMetrics, saveBaseline } from "../utils/proctor";
import ScreenCalibrator from "../components/ScreenCalibrator";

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
  const [calibOpen, setCalibOpen] = useState(false);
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

  function isLaptopCalibrated() {
    if (!calibCenter?.bounds?.userCalibrated || !calibCenter?.bounds?.eyeballCalibrated) return false;
    const sw = typeof window !== "undefined" ? window.screen?.width || window.innerWidth : 0;
    const sh = typeof window !== "undefined" ? window.screen?.height || window.innerHeight : 0;
    if (calibCenter?.screenMeta?.width && sw && Math.abs(calibCenter.screenMeta.width - sw) > 40) return false;
    if (calibCenter?.screenMeta?.height && sh && Math.abs(calibCenter.screenMeta.height - sh) > 40) return false;
    return true;
  }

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
      setError("This job requires opening the interview inside Safe Exam Browser (SEB). Download the free .seb launch file above.");
      return;
    }
    if (devices !== "ok") {
      setError("Working camera and microphone are required to begin.");
      return;
    }
    if (!isLaptopCalibrated()) {
      setError("Complete the mandatory 4-point Eyeball & Screen calibration first so integrity gaze tracking is accurate for your screen.");
      setCalibOpen(true);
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
                <li><strong>Entire-screen proctoring &amp; photos:</strong> Standard browsers must share the entire monitor (plus periodic webcam &amp; screen checks) for recruiter review.</li>
              </ol>
            </div>

            {meta.sebRequired && (
              <div className={meta.sebDetected ? "ok-box row" : "lobby-callout stack"} style={{ justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                {meta.sebDetected ? (
                  <span>
                    <strong>✓ Safe Exam Browser Active</strong> — hardware kiosk lockdown is verified for this session.
                  </span>
                ) : (
                  <>
                    <div>
                      <strong style={{ display: "block", marginBottom: 4 }}>
                        Safe Exam Browser (SEB) Required for this Job
                      </strong>
                      <p className="muted small" style={{ margin: 0 }}>
                        Install the free open-source{" "}
                        <a href="https://safeexambrowser.org/download_en.html" target="_blank" rel="noreferrer">
                          Safe Exam Browser
                        </a>{" "}
                        app (Windows/macOS), then double-click the downloaded launch file below to enter the locked exam kiosk.
                      </p>
                    </div>
                    <div className="actions">
                      <button type="button" className="btn small-btn" onClick={downloadSebConfig}>
                        Download .seb Launch File
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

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
                <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="button" className="btn ghost small-btn" onClick={checkDevices}>
                    Re-check camera &amp; mic
                  </button>
                  <button
                    type="button"
                    className={`btn small-btn ${isLaptopCalibrated() ? "ghost" : ""}`}
                    disabled={devices !== "ok"}
                    onClick={() => setCalibOpen(true)}
                  >
                    {isLaptopCalibrated() ? "Re-calibrate Eyeball & Screen" : "Calibrate Eyeball & Screen (Required)"}
                  </button>
                  {isLaptopCalibrated() ? (
                    <span className="chip ok">
                      Eyeball + Screen calibrated
                      {calibCenter?.screenMeta?.width ? ` (${calibCenter.screenMeta.width}×${calibCenter.screenMeta.height})` : ""}
                    </span>
                  ) : (
                    <span className="chip warn">Required before starting</span>
                  )}
                </div>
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
              <div className={`preflight-step ${isLaptopCalibrated() ? "done" : devices === "ok" ? "checking" : ""}`}>
                <span>{isLaptopCalibrated() ? "✓" : "4."}</span>
                <span>Eyeball &amp; Screen</span>
              </div>
              <div className={`preflight-step ${agree && videoOk && audioOk && baselinePhoto && isLaptopCalibrated() ? "done" : ""}`}>
                <span>{agree && videoOk && audioOk && baselinePhoto && isLaptopCalibrated() ? "✓" : "5."}</span>
                <span>Consent Ready</span>
              </div>
            </div>

            <div className="lobby-confirm-bar">
              <label className="check-row">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span className="muted small">
                  I consent to locked fullscreen mode, eyeball-calibrated gaze monitoring, live camera/microphone monitoring, and verification snapshots shared with the hiring team.
                </span>
              </label>
              {!isLaptopCalibrated() && devices === "ok" && (
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <span className="muted small" style={{ margin: 0, color: "#b45309" }}>
                    Mandatory step: run the 6-second 4-point Eyeball &amp; Screen calibration so the proctor accurately maps your screen vs off-screen glances.
                  </span>
                  <button type="button" className="btn small-btn" onClick={() => setCalibOpen(true)}>
                    Calibrate Now →
                  </button>
                </div>
              )}
              {error && <div className="error" style={{ margin: 0 }}>{error}</div>}
              <button
                className={`btn ${agree && devices === "ok" && baselinePhoto && isLaptopCalibrated() && (!meta.sebRequired || meta.sebDetected) ? "preflight-cta-ready" : ""}`}
                disabled={!agree || busy || devices !== "ok" || !baselinePhoto || !isLaptopCalibrated() || Boolean(meta.sebRequired && !meta.sebDetected)}
                onClick={start}
              >
                {busy ? "Preparing your questions..." : "Confirm & Start Interview →"}
              </button>
            </div>
          </>
        )}
      </div>

      <ScreenCalibrator
        open={calibOpen}
        videoEl={videoRef.current}
        onClose={() => setCalibOpen(false)}
        onSaved={(next) => setCalibCenter(next)}
      />
    </div>
  );
}
