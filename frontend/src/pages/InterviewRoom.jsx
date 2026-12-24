import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useUI } from "../UIContext";
import { startProctoring } from "../utils/proctor";
import AiOrb from "../components/AiOrb";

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

  const [voiceMode, setVoiceMode] = useState(
    () => typeof window !== "undefined" && Boolean(window.MediaRecorder && navigator.mediaDevices)
  );
  const [aiState, setAiState] = useState("idle"); // idle | speaking | listening | processing
  const [micLevel, setMicLevel] = useState(0);
  const [liveCaption, setLiveCaption] = useState("");
  const [silenceCountdown, setSilenceCountdown] = useState(null);

  const [proctorStatus, setProctorStatus] = useState({
    state: "idle",
    text: "Starting integrity monitor...",
    calibrated: false,
  });
  const [gazeState, setGazeState] = useState("Centered");
  const [warning, setWarning] = useState("");

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const eventQueueRef = useRef([]);
  const calibratedRef = useRef(false);
  const warnTimerRef = useRef(null);

  const voiceCleanupRef = useRef(null);
  const recorderRef = useRef(null);
  const micStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const utteranceRef = useRef(null);
  const submittingVoiceRef = useRef(false);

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

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(`verity_interview_${id}`);
    const tabId = Math.random().toString(36).slice(2);
    ch.postMessage({ type: "ping", tabId });
    ch.onmessage = (e) => {
      if (e.data?.tabId === tabId) return;
      if (e.data?.type === "ping") ch.postMessage({ type: "pong", tabId });
      else if (e.data?.type === "pong") setTabConflict(true);
    };
    return () => ch.close();
  }, [id]);

  const flushProctor = useCallback(async () => {
    if (!interview || interview.isPractice) return;
    const batch = eventQueueRef.current.splice(0, 50);
    try {
      await api(`/api/interviews/${id}/proctor`, {
        method: "POST",
        body: { enabled: true, calibrated: calibratedRef.current, events: batch },
      });
    } catch {
      if (batch.length) eventQueueRef.current.unshift(...batch);
    }
  }, [id, interview]);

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
      onGaze: (g) => {
        if (active) setGazeState(g);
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
        flushProctor();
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

  // Release persistent mic/audio stream when leaving voice mode or unmounting
  const releaseMic = useCallback(() => {
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  useEffect(() => {
    if (!voiceMode) releaseMic();
    return () => releaseMic();
  }, [voiceMode, releaseMic]);

  const stopVoiceSession = useCallback(() => {
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    voiceCleanupRef.current?.();
    voiceCleanupRef.current = null;
    setMicLevel(0);
    setSilenceCountdown(null);
  }, []);

  const submitVoiceBlob = useCallback(
    async (blob, questionId, durationSec, pauses) => {
      if (submittingVoiceRef.current) return;
      submittingVoiceRef.current = true;
      setBusy(true);
      setAiState("processing");
      setError("");
      try {
        const form = new FormData();
        form.append("audio", blob, "answer.webm");
        form.append("questionId", questionId);
        form.append("durationSec", String(Math.round(durationSec)));
        form.append("pauses", String(pauses));

        const r = await api(`/api/interviews/${id}/answer-voice`, { method: "POST", body: form });
        if (r.transcript) {
          setLiveCaption(r.transcript);
          toast(`Transcribed: "${r.transcript.slice(0, 80)}${r.transcript.length > 80 ? "..." : ""}"`, "info");
        }
        if (r.status === "completed") {
          releaseMic();
          await flushProctor().catch(() => {});
          navigate(`/interview/${id}/report`, { replace: true });
          return;
        }
        await load();
      } catch (err) {
        setError(err.message);
        toast("Voice upload failed — you can retry or switch to typing.", "error");
        setAiState("idle");
      } finally {
        submittingVoiceRef.current = false;
        setBusy(false);
      }
    },
    [id, flushProctor, load, navigate, releaseMic, toast]
  );

  // Voice Q&A lifecycle: wake audio sink -> speak question -> listen -> auto-advance on 2.8s silence
  useEffect(() => {
    if (!voiceMode || !current || busy) return;

    let cancelled = false;
    let rafId = null;
    let chunks = [];
    let speakTimer = null;
    let afterSpeakTimer = null;

    const ensureAudio = async () => {
      if (!micStreamRef.current) {
        micStreamRef.current = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtxRef.current.state === "suspended") {
        await audioCtxRef.current.resume().catch(() => {});
      }
      return { stream: micStreamRef.current, audioCtx: audioCtxRef.current };
    };

    // Wake speakers/Bluetooth sink with a 300ms ultra-quiet tone so TTS never clips opening words
    const wakeAudioOutput = (audioCtx) => {
      try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        gain.gain.value = 0.0002;
        osc.frequency.value = 220;
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
      } catch {}
    };

    const startListening = async () => {
      if (cancelled) return;
      try {
        const { stream, audioCtx } = await ensureAudio();
        if (cancelled) return;
        setAiState("listening");
        setLiveCaption("");

        const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
        const recorder = new MediaRecorder(stream, {
          ...(mime ? { mimeType: mime } : {}),
          audioBitsPerSecond: 64000,
        });
        recorderRef.current = recorder;
        chunks = [];
        recorder.ondataavailable = (e) => {
          if (e.data?.size) chunks.push(e.data);
        };

        const startedAt = Date.now();
        let hasSpoken = false;
        let speechFrames = 0;
        let lastSpeechAt = Date.now();
        let inPause = false;
        let pauses = 0;
        const noiseSamples = [];
        let threshold = 16;

        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        recorder.onstop = () => {
          try {
            source.disconnect();
          } catch {}
          cancelAnimationFrame(rafId);
          if (cancelled) return;
          const durationSec = (Date.now() - startedAt) / 1000;
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          if (blob.size >= 1500 && hasSpoken) {
            submitVoiceBlob(blob, current._id, durationSec, pauses);
          } else {
            setAiState("idle");
            setError("No clear speech detected. Click 'Replay question & answer' or switch to typing.");
          }
        };

        recorder.start();

        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          const lvl = Math.min(100, Math.round(avg * 2.6));
          setMicLevel(lvl);

          const now = Date.now();
          if (now - startedAt < 400) {
            noiseSamples.push(lvl);
            if (noiseSamples.length >= 6) {
              const base = noiseSamples.reduce((a, b) => a + b, 0) / noiseSamples.length;
              threshold = Math.min(42, Math.max(15, Math.round(base + 9)));
            }
          }

          if (lvl >= threshold) {
            speechFrames += 1;
            if (speechFrames >= 6) hasSpoken = true;
            if (inPause && hasSpoken) pauses += 1;
            inPause = false;
            lastSpeechAt = now;
            setSilenceCountdown(null);
          } else if (hasSpoken) {
            const silentMs = now - lastSpeechAt;
            if (silentMs >= 1100) inPause = true;
            if (silentMs >= 1200) {
              const rem = Math.max(0, Math.ceil((2800 - silentMs) / 1000));
              setSilenceCountdown(rem);
            }
            if (silentMs >= 2800 && recorder.state === "recording") {
              recorder.stop();
              return;
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setVoiceMode(false);
        setAiState("idle");
        toast("Microphone unavailable — switched to typing mode.", "info");
      }
    };

    voiceCleanupRef.current = () => {
      cancelled = true;
      clearTimeout(speakTimer);
      clearTimeout(afterSpeakTimer);
      cancelAnimationFrame(rafId);
      try {
        if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      } catch {}
      utteranceRef.current = null;
    };

    // Keep mic & AudioContext open across questions and wake audio output before speaking
    ensureAudio()
      .then(({ audioCtx }) => {
        if (cancelled) return;
        if ("speechSynthesis" in window) {
          setAiState("speaking");
          window.speechSynthesis.cancel();
          wakeAudioOutput(audioCtx);
          speakTimer = setTimeout(() => {
            if (cancelled) return;
            const u = new SpeechSynthesisUtterance(current.text);
            const voices = window.speechSynthesis.getVoices?.() || [];
            const enVoice =
              voices.find((v) => v.lang?.startsWith("en") && v.localService) ||
              voices.find((v) => v.lang?.startsWith("en"));
            if (enVoice) u.voice = enVoice;
            u.rate = 0.96;
            u.onend = () => {
              afterSpeakTimer = setTimeout(() => {
                if (!cancelled) startListening();
              }, 350);
            };
            u.onerror = () => {
              if (!cancelled) startListening();
            };
            utteranceRef.current = u;
            window.speechSynthesis.resume?.();
            window.speechSynthesis.speak(u);
          }, 400);
        } else {
          startListening();
        }
      })
      .catch(() => {
        setVoiceMode(false);
        setAiState("idle");
        toast("Microphone unavailable — switched to typing mode.", "info");
      });

    return () => {
      cancelled = true;
      stopVoiceSession();
    };
  }, [voiceMode, current?._id, busy, stopVoiceSession, submitVoiceBlob, toast]);

  function finishVoiceEarly() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
  }

  function skipTtsNow() {
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  }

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
    stopVoiceSession();
    releaseMic();
    setBusy(true);
    try {
      await flushProctor().catch(() => {});
      await api(`/api/interviews/${id}/finish`, { method: "POST" });
      navigate(`/interview/${id}/report`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const orbLabel =
    aiState === "speaking"
      ? "AI is reading the question..."
      : aiState === "listening"
      ? silenceCountdown != null
        ? `Finishing answer in ${silenceCountdown}s...`
        : "Listening — speak naturally; pauses auto-advance"
      : aiState === "processing"
      ? "Transcribing & evaluating your answer..."
      : "Ready";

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
              {proctorStatus.calibrated && (
                <span className={`chip ${gazeState === "Centered" ? "ok" : "warn"}`}>
                  Gaze: {gazeState}
                </span>
              )}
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
        <div className="actions">
          <button
            type="button"
            className="btn ghost small-btn"
            disabled={busy}
            onClick={() => {
              if (voiceMode) stopVoiceSession();
              setVoiceMode((v) => !v);
              setAiState("idle");
            }}
          >
            {voiceMode ? "Switch to typing" : "Use voice"}
          </button>
          <button className="btn danger small-btn" onClick={endInterview} disabled={busy}>
            End interview
          </button>
        </div>
      </div>

      {current ? (
        <div className="card room-card stack">
          <div className="round-title" style={{ marginTop: 0 }}>{ROUND_LABEL[current.round]}</div>
          <h2 className="q-text">{current.text}</h2>

          {voiceMode ? (
            <div className="stack" style={{ alignItems: "center", padding: "12px 0" }}>
              <AiOrb state={aiState} micLevel={micLevel} label={orbLabel} />
              {liveCaption && <div className="answer-box" style={{ width: "100%" }}>{liveCaption}</div>}
              {error && <div className="error" style={{ width: "100%" }}>{error}</div>}
              <div className="actions">
                {aiState === "speaking" && (
                  <button type="button" className="btn ghost small-btn" onClick={skipTtsNow}>
                    Skip AI voice & answer now
                  </button>
                )}
                {aiState === "listening" && (
                  <button type="button" className="btn small-btn" onClick={finishVoiceEarly}>
                    Done speaking
                  </button>
                )}
                {aiState === "idle" && !busy && (
                  <button
                    type="button"
                    className="btn ghost small-btn"
                    onClick={() => {
                      setError("");
                      setVoiceMode(false);
                      setTimeout(() => setVoiceMode(true), 50);
                    }}
                  >
                    Replay question & answer
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="stack">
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
          )}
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
