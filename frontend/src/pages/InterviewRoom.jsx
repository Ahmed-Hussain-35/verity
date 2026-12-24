import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useUI } from "../UIContext";
import { startProctoring } from "../utils/proctor";

const ROUND_LABEL = {
  hr: "HR round",
  technical: "Technical round",
  behavioral: "Behavioral round",
};

export default function InterviewRoom() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { confirm, toast } = useUI();

  const [interview, setInterview] = useState(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tabConflict, setTabConflict] = useState(false);

  const [proctorStatus, setProctorStatus] = useState({
    state: "idle",
    text: "Starting integrity monitor...",
    calibrated: false,
  });
  const [warning, setWarning] = useState("");

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const eventQueueRef = useRef([]);
  const calibratedRef = useRef(false);
  const warnTimerRef = useRef(null);

  const load = useCallback(async () => {
    const d = await api(`/api/interviews/${id}`);
    if (d.status === "completed") {
      navigate(`/interview/${id}/report`, { replace: true });
      return;
    }
    setInterview(d);
  }, [id, navigate]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  const current = interview?.questions?.find((q) => !q.answered);
  const answeredCount = interview?.questions?.filter((q) => q.answered).length || 0;
  const draftKey = current ? `verity_draft_${id}_${current._id}` : null;

  // Restore saved answer draft on question change
  useEffect(() => {
    if (!draftKey) return;
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) setAnswer(saved);
    } catch {}
  }, [draftKey]);

  function onAnswerChange(val) {
    setAnswer(val);
    if (!draftKey) return;
    try {
      if (val) localStorage.setItem(draftKey, val);
      else localStorage.removeItem(draftKey);
    } catch {}
  }

  // Prevent opening the same interview in two browser tabs
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(`verity_interview_${id}`);
    const tabId = Math.random().toString(36).slice(2);
    ch.postMessage({ type: "ping", tabId });
    ch.onmessage = (e) => {
      if (e.data?.tabId === tabId) return;
      if (e.data?.type === "ping") {
        ch.postMessage({ type: "pong", tabId });
      } else if (e.data?.type === "pong") {
        setTabConflict(true);
      }
    };
    return () => ch.close();
  }, [id]);

  const flushProctor = useCallback(async () => {
    if (!interview || interview.isPractice) return;
    const batch = eventQueueRef.current.splice(0, 50);
    try {
      await api(`/api/interviews/${id}/proctor`, {
        method: "POST",
        body: {
          enabled: true,
          calibrated: calibratedRef.current,
          events: batch,
        },
      });
    } catch {
      // Never block interview flow on proctoring network hiccup
      if (batch.length) eventQueueRef.current.unshift(...batch);
    }
  }, [id, interview]);

  // Browser-side MediaPipe proctoring (only on real job interviews)
  useEffect(() => {
    if (!interview || interview.isPractice) return;
    if (!videoRef.current || !canvasRef.current) return;

    let stopFn = () => {};
    let active = true;

    startProctoring({
      videoEl: videoRef.current,
      canvasEl: canvasRef.current,
      onStatus: (st) => {
        if (!active) return;
        calibratedRef.current = Boolean(st.calibrated);
        setProctorStatus(st);
        if (st.calibrated) flushProctor();
      },
      onWarning: (msg) => {
        if (!active) return;
        setWarning(msg);
        clearTimeout(warnTimerRef.current);
        warnTimerRef.current = setTimeout(() => setWarning(""), 4500);
      },
      onEvent: (ev) => {
        if (!active) return;
        eventQueueRef.current.push(ev);
      },
    }).then((fn) => {
      if (active) stopFn = fn;
      else fn?.();
    });

    const timer = setInterval(() => {
      if (eventQueueRef.current.length > 0) flushProctor();
    }, 10000);

    return () => {
      active = false;
      clearInterval(timer);
      clearTimeout(warnTimerRef.current);
      stopFn?.();
    };
  }, [interview?.isPractice, interview?._id, flushProctor]);

  if (error && !interview)
    return (
      <div className="page">
        <div className="error">{error}</div>
      </div>
    );
  if (!interview) return <p className="muted center">Loading interview...</p>;

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api(`/api/interviews/${id}/answer`, {
        method: "POST",
        body: { questionId: current._id, answer },
      });
      try {
        if (draftKey) localStorage.removeItem(draftKey);
      } catch {}
      setAnswer("");
      if (r.status === "completed") {
        await flushProctor().catch(() => {});
        navigate(`/interview/${id}/report`, { replace: true });
        return;
      }
      await load();
    } catch (err) {
      setError(err.message);
      toast("Could not save answer — your draft is kept safely.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function endInterview() {
    const ok = await confirm({
      title: "End interview now?",
      message:
        "Questions you have not answered will be skipped, and you cannot continue afterwards.",
      confirmText: "End interview",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      // Flush queued events best-effort; never let proctoring stop finishing
      await flushProctor().catch(() => {});
      await api(`/api/interviews/${id}/finish`, { method: "POST" });
      navigate(`/interview/${id}/report`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand">Verity</span>
        <div className="topbar-right">
          {interview.isPractice && <span className="chip accent">Practice</span>}
          <span className="muted">{interview.role}</span>
        </div>
      </header>

      {tabConflict && (
        <div className="error">
          This interview appears to be open in another tab. Close the other tab to avoid losing answers or triggering flags.
        </div>
      )}

      {!interview.isPractice && (
        <div className="card proctor-bar">
          <div className="proctor-stage">
            <video ref={videoRef} className="proctor-video" autoPlay muted playsInline />
            <canvas ref={canvasRef} className="proctor-canvas" />
          </div>
          <div className="stack" style={{ flex: 1, minWidth: 200 }}>
            <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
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
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              Face, iris, and tab-switch integrity monitoring runs locally in your browser. No video is uploaded.
            </p>
            {warning && <div className="proctor-warning">{warning}</div>}
          </div>
        </div>
      )}

      <div className="room-bar">
        <span className="muted">
          Question {answeredCount + 1} of {interview.questions.length}
        </span>
        <button className="btn danger small-btn" onClick={endInterview} disabled={busy}>
          End interview
        </button>
      </div>

      {current ? (
        <div className="card room-card">
          <div className="round-title">{ROUND_LABEL[current.round]}</div>
          <h2 className="q-text">{current.text}</h2>
          <form onSubmit={submit} className="stack" style={{ marginTop: 16 }}>
            <textarea
              rows={8}
              placeholder="Type your answer the way you would say it in the interview. Drafts auto-save locally."
              value={answer}
              onChange={(e) => onAnswerChange(e.target.value)}
              required
            />
            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={busy || !answer.trim()}>
              {busy ? "Saving your answer..." : "Submit answer"}
            </button>
          </form>
        </div>
      ) : (
        <div className="card">
          <p className="muted">All questions are answered.</p>
          {error && <div className="error">{error}</div>}
          <button className="btn" onClick={endInterview} disabled={busy}>
            {busy ? "Finishing..." : "View your report"}
          </button>
        </div>
      )}
    </div>
  );
}
