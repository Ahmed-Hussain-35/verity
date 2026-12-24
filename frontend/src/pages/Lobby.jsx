import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";

const ROUND_LABEL = { hr: "HR", technical: "Technical", behavioral: "Behavioral" };

export default function Lobby() {
  const { applicationId } = useParams();
  const navigate = useNavigate();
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
    api(`/api/applications/${applicationId}`).then(setApp).catch((e) => setError(e.message));
    return stopDevices;
  }, [applicationId]);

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
      <header className="topbar">
        <span className="brand">Verity</span>
        <Link className="btn ghost" to="/">Back to home</Link>
      </header>

      <div className="card">
        <div className="round-title">Interview lobby</div>
        <h2 style={{ margin: "0 0 4px" }}>{app.job?.title}</h2>
        <div className="muted">{app.job?.company}</div>
        {rounds.length > 0 && (
          <div className="chips">
            {rounds.map((r) => (
              <span className="tag" key={r}>{ROUND_LABEL[r]} round</span>
            ))}
            <span className="tag">{app.job.interview.mode} length</span>
          </div>
        )}
      </div>

      {blocked ? (
        <div className="card">
          <div className="error">Your resume did not pass the check for this job, so the interview is not available.</div>
        </div>
      ) : (
        <>
          <div className="lobby-grid">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Before you start</h3>
              <ul className="rules">
                <li>An AI interviewer asks questions based on the job and your resume.</li>
                <li>Your browser runs live face, eye, and tab-switch integrity checks during the interview (no raw video is uploaded; only timestamped events and a risk score go to the recruiter).</li>
                <li>You get no feedback during the interview. Your results appear afterwards if enabled by the company.</li>
                <li>You have one attempt. Use a quiet, well-lit place with only your face in view.</li>
                <li>You can use End interview at any time. Unanswered questions are skipped.</li>
              </ul>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>Camera and microphone</h3>
              <video ref={videoRef} className="preview" autoPlay muted playsInline />
              <div className="meter" style={{ margin: "10px 0" }}>
                <span style={{ width: `${level}%` }} />
              </div>
              {devices === "ok" && <div className="ok-box">Camera and microphone are working. Say something to see the bar move.</div>}
              {devices === "blocked" && (
                <div className="error">
                  Could not access your camera or microphone. Allow them using the lock icon in the address bar, then check again.
                </div>
              )}
              <button className="btn ghost small-btn" style={{ marginTop: 10 }} onClick={checkDevices}>
                {devices === "idle" ? "Check camera and microphone" : "Check again"}
              </button>
              {devices !== "ok" && (
                <p className="muted small">
                  For now you can continue without them. They will be required once voice answers and proctoring are added.
                </p>
              )}
            </div>
          </div>

          <div className="card stack">
            <label className="check-row">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span className="muted">
                I understand this interview is run by an AI, and that my camera (face and eye tracking), microphone, and tab activity may be monitored for integrity with events shared with the recruiter.
              </span>
            </label>
            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={!agree || busy} onClick={start}>
              {busy ? "Preparing your questions (about 20 seconds)..." : "Start interview"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}