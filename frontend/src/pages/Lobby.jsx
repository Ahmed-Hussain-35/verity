import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import VerityLogo from "../components/Logo";
import DesktopRequired from "../components/DesktopRequired";
import { useIsMobile } from "../utils/device";

const ROUND_LABEL = { hr: "HR", technical: "Technical", behavioral: "Behavioral" };

export default function Lobby() {
  const { applicationId } = useParams();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const audioCtxRef = useRef(null);

  const [app, setApp] = useState(null);
  const [devices, setDevices] = useState("idle"); // idle | ok | blocked
  const [level, setLevel] = useState(0);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isMobile) return;
    api(`/api/applications/${applicationId}`).then(setApp).catch((e) => setError(e.message));
    return stopDevices;
  }, [applicationId, isMobile]);

  function stopDevices() {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
  }

  async function checkDevices() {
    setError("");
    stopDevices();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;

      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setLevel(Math.min(100, Math.round(avg * 2.5)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      setDevices("ok");
    } catch {
      setDevices("blocked");
    }
  }

  async function start() {
    setError("");
    setBusy(true);
    try {
      await document.documentElement.requestFullscreen?.().catch(() => {});
      const interview = await api(`/api/interviews/from-application/${applicationId}`, {
        method: "POST",
      });
      stopDevices();
      navigate(`/interview/${interview._id}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (isMobile) {
    return <DesktopRequired title="Switch to a laptop or desktop to take this interview" />;
  }

  if (error && !app)
    return (
      <div className="page">
        <div className="error">{error}</div>
        <Link to="/">Back to home</Link>
      </div>
    );
  if (!app) return <p className="muted center">Loading...</p>;

  const blocked = app.status === "resume_rejected";
  const rounds = app.job?.interview?.rounds || [];

  return (
    <div className="page">
      <header className="topbar sticky-nav">
        <span className="brand-link">
          <VerityLogo size={26} />
          <span className="brand">Verity</span>
        </span>
        <Link className="btn ghost small-btn" to="/">← Back to dashboard</Link>
      </header>

      <div className="card glass-card instructions-modal stack">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div className="round-title" style={{ marginTop: 0 }}>Interview Instructions</div>
            <h2 style={{ margin: "0 0 4px" }}>{app.job?.title}</h2>
            <div className="muted">{app.job?.company}</div>
          </div>
          {rounds.length > 0 && (
            <div className="chips" style={{ margin: 0 }}>
              {rounds.map((r) => (
                <span className="tag" key={r}>{ROUND_LABEL[r]}</span>
              ))}
              <span className="tag">{app.job.interview.mode}</span>
            </div>
          )}
        </div>

        {blocked ? (
          <div className="error" style={{ marginBottom: 0 }}>
            Your résumé did not meet the cutoff for this role, so the interview is not available.
          </div>
        ) : (
          <>
            <div className="lobby-callout">
              <strong style={{ display: "block", marginBottom: 6 }}>Before You Start</strong>
              <ol className="rules">
                <li>Test your camera and microphone below for clear audio and framing.</li>
                <li>Choose a quiet, well-lit space with only you in frame.</li>
                <li>Ensure fullscreen mode stays enabled—switching tabs or exiting fullscreen locks the session and records an attempt.</li>
              </ol>
            </div>

            <div className="lobby-grid">
              <div>
                <strong style={{ display: "block", marginBottom: 10 }}>During the Interview</strong>
                <ol className="rules">
                  <li>AI asks tailored questions based on the role and your résumé.</li>
                  <li>Speak clearly; brief natural pauses let Verity advance automatically.</li>
                  <li>Camera, gaze, and tab activity stay monitored throughout.</li>
                  <li>You have one attempt. Use End interview anytime to submit early.</li>
                </ol>
              </div>

              <div className="stack" style={{ gap: 10 }}>
                <strong style={{ display: "block" }}>Camera &amp; Microphone Check</strong>
                <video ref={videoRef} className="preview" autoPlay muted playsInline />
                <div className="meter">
                  <span style={{ width: `${level}%` }} />
                </div>
                {devices === "ok" && <div className="ok-box" style={{ marginBottom: 0 }}>Camera and microphone ready.</div>}
                {devices === "blocked" && (
                  <div className="error" style={{ marginBottom: 0 }}>
                    Allow camera and microphone access in the browser address bar and retry.
                  </div>
                )}
                <div>
                  <button type="button" className="btn ghost small-btn" onClick={checkDevices}>
                    {devices === "idle" ? "Check camera & microphone" : "Check again"}
                  </button>
                </div>
              </div>
            </div>

            <div className="lobby-confirm-bar">
              <label className="check-row">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span className="muted small">
                  I understand this interview runs in locked fullscreen mode and that my camera, microphone, and tab activity are monitored for integrity.
                </span>
              </label>
              {error && <div className="error" style={{ margin: 0 }}>{error}</div>}
              <button className="btn" disabled={!agree || busy} onClick={start}>
                {busy ? "Preparing your questions..." : "Got it, Let's Start →"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
