import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useUI } from "../UIContext";
import AiOrb from "../components/AiOrb";
import ProctorMonitor from "../components/ProctorMonitor";
import ErrorBoundary from "../components/ErrorBoundary";
import VerityLogo from "../components/Logo";
import DesktopRequired from "../components/DesktopRequired";
import { useIsMobile } from "../utils/device";
import { captureCompressedSnapshot } from "../utils/proctor";

const ROUND_LABEL = {
  hr: "HR round",
  technical: "Technical round",
  behavioral: "Behavioral round",
};

export default function InterviewRoom() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { confirm, toast } = useUI();
  const isMobile = useIsMobile();

  const [interview, setInterview] = useState(null);
  const testMode = searchParams.get("test") === "1" || Boolean(interview?.isTestMode);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tabConflict, setTabConflict] = useState(false);
  const [testEvents, setTestEvents] = useState([]);
  const [lockedOut, setLockedOut] = useState(false);
  const [lockReason, setLockReason] = useState("");
  const [escapeCount, setEscapeCount] = useState(0);
  const [cameraState, setCameraState] = useState("loading");
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [micBlocked, setMicBlocked] = useState(false);
  const [voiceRetryKey, setVoiceRetryKey] = useState(0);
  const [screenShareState, setScreenShareState] = useState("idle"); // idle | active | lost
  const [screenError, setScreenError] = useState("");
  const [sessionEnded, setSessionEnded] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [roundBanner, setRoundBanner] = useState("");
  const [gradingStage, setGradingStage] = useState(0);
  const prevRoundRef = useRef(null);
  const seenRoundsRef = useRef(new Set());

  const [voiceMode, setVoiceMode] = useState(
    () => typeof window !== "undefined" && Boolean(window.MediaRecorder && navigator.mediaDevices)
  );
  const [aiState, setAiState] = useState("idle");
  const aiStateRef = useRef("idle");
  aiStateRef.current = aiState;
  const [liveCaption, setLiveCaption] = useState("");
  const [silenceCountdown, setSilenceCountdown] = useState(null);
  const [codeSnippet, setCodeSnippet] = useState("");
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [questionSecLeft, setQuestionSecLeft] = useState(null);

  const ringRef = useRef(null);
  const codeSnippetRef = useRef("");
  codeSnippetRef.current = codeSnippet;
  const scratchTypingUntilRef = useRef(0);
  const questionMetaRef = useRef({ questionIndex: 0, questionTopic: "" });
  const suppressAutoVoiceRef = useRef(false);
  const timeoutHandledRef = useRef(false);
  const timerExpiredRef = useRef(false);
  const selectingScreenRef = useRef(false);
  const focusGraceUntilRef = useRef(Date.now() + 3000);
  const screenStreamRef = useRef(null);
  const screenVideoRef = useRef(null);
  const screenSnapCountRef = useRef(0);
  const screenSnapTimerRef = useRef(null);
  const lastMultiSessionAtRef = useRef(0);
  const sessionNonceRef = useRef(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const eventQueueRef = useRef([]);
  const calibratedRef = useRef(false);
  const completedRef = useRef(false);
  const lastLockLogRef = useRef(0);
  const escapeCountRef = useRef(0);
  const lockedOutRef = useRef(false);
  lockedOutRef.current = lockedOut;

  const voiceCleanupRef = useRef(null);
  const recorderRef = useRef(null);
  const micStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const proctorAudioRef = useRef(null);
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
    if (isMobile) return;
    load().catch((e) => setError(e.message));
  }, [load, isMobile]);

  useEffect(() => {
    if (isMobile || !interview?._id || interview.status === "completed") return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [isMobile, interview?._id, interview?.status]);

  const current = interview?.questions?.find((q) => !q.answered);
  const isConversational = Boolean(
    interview?.conversational ?? (interview?.mode === "dynamic" && !interview?.isPractice)
  );
  const answeredCount = interview?.questions?.filter((q) => q.answered).length || 0;
  questionMetaRef.current = {
    questionIndex: current ? answeredCount + 1 : answeredCount,
    questionTopic: current?.topic || "",
  };
  const draftKey = current ? `verity_draft_${id}_${current._id}` : null;
  const codeDraftKey = current ? `verity_code_${id}_${current._id}` : null;
  const proctorEnabled = Boolean(interview && (!interview.isPractice || testMode));
  const screenShareRequired = Boolean(
    proctorEnabled &&
      !interview?.sebVerified &&
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.getDisplayMedia
  );
  const screenBlocked = Boolean(screenShareRequired && screenShareState !== "active");
  const cameraBlocked = proctorEnabled && (cameraState === "unavailable" || cameraState === "lost");
  const effectiveBlocked = lockedOut || cameraBlocked || micBlocked || screenBlocked;
  const effectiveVoiceMode = proctorEnabled ? true : voiceMode;

  const questionBudgetSec = current?.round === "technical" ? 180 : 120;

  useEffect(() => {
    let savedCode = "";
    if (codeDraftKey) {
      try {
        savedCode = localStorage.getItem(codeDraftKey) || "";
      } catch {}
    }
    setCodeSnippet(savedCode);
    setScratchpadOpen(Boolean(current?.requiresCode || savedCode));
    scratchTypingUntilRef.current = 0;
    timeoutHandledRef.current = false;
    timerExpiredRef.current = false;
    if (current?._id) {
      setQuestionSecLeft(current.round === "technical" ? 180 : 120);
    } else {
      setQuestionSecLeft(null);
    }
  }, [current?._id, current?.round, codeDraftKey]);

  useEffect(() => {
    if (!current?._id || busy || effectiveBlocked || sessionEnded) return;
    if (aiState !== "listening" && effectiveVoiceMode) return;
    const t = setInterval(() => {
      setQuestionSecLeft((s) => {
        if (s == null || s <= 0) return 0;
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [current?._id, busy, effectiveBlocked, sessionEnded, aiState, effectiveVoiceMode]);

  useEffect(() => {
    if (questionSecLeft !== 0 || timeoutHandledRef.current || busy) return;
    if (current?.round === "technical" && codeSnippetRef.current?.trim()) {
      timeoutHandledRef.current = true;
      toast("Question time budget reached — submitting your code & technical response.", "info");
      submitTechnicalWritten();
      return;
    }
    if (aiState === "listening" && recorderRef.current?.state === "recording") {
      timeoutHandledRef.current = true;
      timerExpiredRef.current = true;
      toast("Question time budget reached — wrapping up your response.", "info");
      recorderRef.current.stop();
    }
  }, [questionSecLeft, aiState, busy, current?.round, toast]);

  useEffect(() => {
    const r = current?.round;
    if (!r) return;
    if (isConversational) {
      seenRoundsRef.current.add(r);
      prevRoundRef.current = r;
      return;
    }
    if (prevRoundRef.current && prevRoundRef.current !== r) {
      setRoundBanner(`Advancing to ${ROUND_LABEL[r] || r}`);
      const t = setTimeout(() => setRoundBanner(""), 2800);
      prevRoundRef.current = r;
      return () => clearTimeout(t);
    }
    prevRoundRef.current = r;
  }, [current?.round, isConversational]);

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

  const liveMetaRef = useRef({
    answeredCount: 0,
    totalQuestions: 0,
    currentRound: "",
    cameraState: "loading",
    screenShareState: "idle",
  });
  liveMetaRef.current = {
    answeredCount,
    totalQuestions: Math.max(interview?.questions?.length || 0, interview?.plannedTotal || 0),
    currentRound: current?.round || "",
    cameraState,
    screenShareState,
  };

  const buildLiveState = useCallback(
    (active = true) => {
      const m = liveMetaRef.current;
      return {
        active: Boolean(active && !completedRef.current),
        sessionNonce: sessionNonceRef.current,
        currentQuestionIndex: m.answeredCount + 1,
        totalQuestions: m.totalQuestions,
        currentRound: m.currentRound,
        cameraOk: m.cameraState === "active" || m.cameraState === "calibrating",
        fullscreenOk: typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false,
        screenShareOk: m.screenShareState === "active",
      };
    },
    []
  );

  const flushProctor = useCallback(async () => {
    if (!proctorEnabled || completedRef.current) return;
    const batch = eventQueueRef.current.splice(0, 50);
    try {
      const res = await api(`/api/interviews/${id}/proctor`, {
        method: "POST",
        body: {
          enabled: true,
          calibrated: calibratedRef.current,
          events: batch,
          liveState: buildLiveState(true),
        },
      });
      if (res?.terminated) {
        completedRef.current = true;
        setSessionEnded(true);
        exitFullscreenSafe();
        releaseMic();
        releaseScreenShare();
        toast("Interview ended due to reaching maximum integrity violations (3/3).", "error");
        navigate(`/interview/${id}/report${testMode ? "?test=1" : ""}`, { replace: true });
        return;
      }
      if (res?.sessionConflict) {
        setTabConflict(true);
        const now = Date.now();
        if (now - lastMultiSessionAtRef.current >= 60000) {
          lastMultiSessionAtRef.current = now;
          eventQueueRef.current.push({
            type: "multi_session",
            at: new Date().toISOString(),
            durationSec: 0,
            confidence: 1,
            detail: "Interview accessed from another browser or incognito window",
            questionIndex: questionMetaRef.current.questionIndex,
            questionTopic: questionMetaRef.current.questionTopic,
          });
        }
      }
    } catch {
      if (batch.length) eventQueueRef.current.unshift(...batch);
    }
  }, [buildLiveState, id, proctorEnabled]);

  useEffect(() => {
    if (!proctorEnabled || sessionEnded) return;
    flushProctor();
    const timer = setInterval(() => {
      flushProctor();
    }, 8000);
    return () => clearInterval(timer);
  }, [proctorEnabled, sessionEnded, flushProctor]);

  const onProctorStatus = useCallback(
    (st) => {
      setCameraState(st.state || "loading");
      calibratedRef.current = Boolean(st.calibrated);
      if (st.calibrated || st.state === "unavailable" || st.state === "lost") {
        flushProctor();
      }
    },
    [flushProctor]
  );

  const onProctorSnapshot = useCallback(
    async (snap) => {
      if (!proctorEnabled || completedRef.current || !snap?.image) return;
      const taggedSnap = {
        ...snap,
        questionIndex: questionMetaRef.current.questionIndex,
        questionTopic: questionMetaRef.current.questionTopic,
      };
      try {
        await api(`/api/interviews/${id}/proctor`, {
          method: "POST",
          body: { enabled: true, snapshot: taggedSnap, liveState: buildLiveState(true) },
        });
      } catch {}
    },
    [buildLiveState, id, proctorEnabled]
  );

  const flushProctorKeepalive = useCallback(
    (extraEvents = [], forceInactive = false) => {
      if (!proctorEnabled) return;
      const batch = [...eventQueueRef.current.splice(0, 50), ...extraEvents];
      if (!batch.length && !forceInactive) return;
      const base = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
      const token = localStorage.getItem("verity_token");
      if (!base || !token) return;
      try {
        fetch(`${base}/api/interviews/${id}/proctor`, {
          method: "POST",
          keepalive: true,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            enabled: true,
            calibrated: calibratedRef.current,
            events: batch,
            ...(forceInactive ? { liveState: buildLiveState(false) } : {}),
          }),
        }).catch(() => {});
      } catch {}
    },
    [buildLiveState, id, proctorEnabled]
  );

  const releaseMic = useCallback(() => {
    try {
      proctorAudioRef.current?.source?.disconnect();
    } catch {}
    proctorAudioRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }, []);

  const getAudioTelemetry = useCallback(() => {
    const rec = proctorAudioRef.current;
    if (!rec?.analyser || !rec?.data) return null;
    rec.analyser.getByteFrequencyData(rec.data);
    let sum = 0;
    const end = Math.min(20, rec.data.length);
    const start = Math.min(2, end);
    for (let i = start; i < end; i++) sum += rec.data[i];
    const count = Math.max(1, end - start);
    const speechBand = Math.min(100, Math.round((sum / count) * 2.5));
    return { speechBand, aiState: aiStateRef.current };
  }, []);

  const releaseScreenShare = useCallback(() => {
    clearTimeout(screenSnapTimerRef.current);
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
      screenVideoRef.current = null;
    }
  }, []);

  const exitFullscreenSafe = useCallback(() => {
    try {
      navigator.keyboard?.unlock?.();
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    } catch {}
  }, []);

  const submitFinish = useCallback(
    async (reason = "") => {
      const pendingEvents = proctorEnabled ? eventQueueRef.current.splice(0, 50) : [];
      completedRef.current = true;
      setSessionEnded(true);
      setLockedOut(false);
      exitFullscreenSafe();
      try {
        window.speechSynthesis?.cancel();
      } catch {}
      voiceCleanupRef.current?.();
      releaseMic();
      releaseScreenShare();
      setBusy(true);
      setGradingStage(1);
      const t2 = setTimeout(() => setGradingStage(2), 380);
      const t3 = setTimeout(() => setGradingStage(3), 760);
      try {
        if (proctorEnabled) {
          try {
            await api(`/api/interviews/${id}/proctor`, {
              method: "POST",
              body: {
                enabled: true,
                calibrated: calibratedRef.current,
                events: pendingEvents,
                liveState: buildLiveState(false),
              },
            });
          } catch {}
        }
        await api(`/api/interviews/${id}/finish`, {
          method: "POST",
          body: reason ? { reason } : undefined,
        });
        clearTimeout(t2);
        clearTimeout(t3);
        setGradingStage(3);
        await new Promise((r) => setTimeout(r, 320));
        navigate(`/interview/${id}/report${testMode ? "?test=1" : ""}`, { replace: true });
      } catch (err) {
        clearTimeout(t2);
        clearTimeout(t3);
        setGradingStage(0);
        completedRef.current = false;
        setSessionEnded(false);
        setError(err.message);
        setBusy(false);
      }
    },
    [buildLiveState, exitFullscreenSafe, id, navigate, proctorEnabled, releaseMic, releaseScreenShare, testMode]
  );

  const registerEscapeViolation = useCallback(
    (reasonText) => {
      if (completedRef.current || !proctorEnabled) return;
      if (lockedOutRef.current) return;
      lockedOutRef.current = true;
      const next = escapeCountRef.current + 1;
      escapeCountRef.current = next;
      setEscapeCount(next);
      setLockReason(reasonText);
      setLockedOut(true);
      if (next >= 3) {
        toast("Maximum integrity violations (3/3) reached. Ending interview.", "error");
        submitFinish("violation_limit");
      }
    },
    [proctorEnabled, submitFinish, toast]
  );

  const canCheckFocus = useCallback(() => {
    if (!proctorEnabled || completedRef.current) return false;
    if (selectingScreenRef.current || lockedOutRef.current) return false;
    if (Date.now() < focusGraceUntilRef.current) return false;
    if (screenShareRequired && !screenStreamRef.current) return false;
    return true;
  }, [proctorEnabled, screenShareRequired]);

  const onProctorEvent = useCallback(
    (ev) => {
      if (
        (selectingScreenRef.current || Date.now() < focusGraceUntilRef.current) &&
        (ev.type === "tab_switch" || ev.type === "window_resize")
      ) {
        return;
      }
      const taggedEv = {
        ...ev,
        questionIndex: questionMetaRef.current.questionIndex,
        questionTopic: questionMetaRef.current.questionTopic,
      };
      eventQueueRef.current.push(taggedEv);
      if (testMode) {
        setTestEvents((prev) => [taggedEv, ...prev].slice(0, 12));
      }
      if (ev.type === "tab_switch" && proctorEnabled && !completedRef.current) {
        registerEscapeViolation(
          ev.detail || "Window switch or tab change detected. Switching windows is blocked during the interview."
        );
      }
      flushProctor();
    },
    [flushProctor, proctorEnabled, registerEscapeViolation, testMode]
  );

  const startEntireScreenShare = useCallback(async () => {
    if (!screenShareRequired) return true;
    setScreenError("");
    selectingScreenRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: "monitor",
          frameRate: { ideal: 2, max: 5 },
        },
        audio: false,
        monitorTypeSurfaces: "include",
        selfBrowserSurface: "exclude",
      });
      const track = stream.getVideoTracks()[0];
      const surface = track?.getSettings?.()?.displaySurface;
      if (surface && surface !== "monitor") {
        stream.getTracks().forEach((t) => t.stop());
        setScreenError(
          `You selected a ${surface === "browser" ? "browser tab" : "single window"}. You MUST choose "Entire Screen" for proctoring.`
        );
        setScreenShareState("lost");
        return false;
      }

      releaseScreenShare();
      screenStreamRef.current = stream;
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.srcObject = stream;
      await v.play().catch(() => {});
      screenVideoRef.current = v;
      setScreenShareState("active");

      const scheduleScreenSnap = (delayMs) => {
        screenSnapTimerRef.current = setTimeout(() => {
          if (completedRef.current || !screenStreamRef.current || screenSnapCountRef.current >= 8) return;
          const img = captureCompressedSnapshot(screenVideoRef.current, 900, 0.42);
          if (img) {
            screenSnapCountRef.current += 1;
            onProctorSnapshot({
              kind: "screen",
              detail: "Periodic entire-screen integrity capture",
              image: img,
            });
          }
          scheduleScreenSnap(16000 + Math.round(Math.random() * 8000));
        }, delayMs);
      };
      scheduleScreenSnap(6000 + Math.round(Math.random() * 3000));

      track?.addEventListener("ended", () => {
        if (completedRef.current) return;
        releaseScreenShare();
        setScreenShareState("lost");
        const ev = {
          type: "screen_share_lost",
          at: new Date().toISOString(),
          durationSec: 0,
          confidence: 1,
          detail: "Entire-screen sharing was stopped during the interview",
          questionIndex: questionMetaRef.current.questionIndex,
          questionTopic: questionMetaRef.current.questionTopic,
        };
        eventQueueRef.current.push(ev);
        if (testMode) setTestEvents((prev) => [ev, ...prev].slice(0, 12));
        flushProctor();
        registerEscapeViolation(
          "Entire-screen sharing stopped. Keep sharing your full monitor to continue."
        );
      });
      return true;
    } catch {
      setScreenError("Allow 'Entire Screen' sharing in the browser prompt to proceed.");
      return false;
    } finally {
      focusGraceUntilRef.current = Date.now() + 2400;
      setTimeout(() => {
        selectingScreenRef.current = false;
      }, 900);
    }
  }, [flushProctor, onProctorSnapshot, registerEscapeViolation, releaseScreenShare, screenShareRequired, testMode]);

  const enterFullscreen = useCallback(async () => {
    try {
      if (screenShareRequired && screenShareState !== "active") {
        const ok = await startEntireScreenShare();
        if (!ok) return;
      }
      focusGraceUntilRef.current = Math.max(focusGraceUntilRef.current, Date.now() + 2200);
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
      await navigator.keyboard?.lock?.(["Escape", "Tab"]).catch(() => {});
      if (!document.fullscreenElement) {
        setLockReason("Click 'Return to fullscreen & resume' to lock fullscreen mode.");
        setLockedOut(true);
        return;
      }
      focusGraceUntilRef.current = Math.max(focusGraceUntilRef.current, Date.now() + 1800);
      setLockedOut(false);
      setLockReason("");
      flushProctor();
    } catch {
      setLockReason("Click 'Return to fullscreen & resume' to lock fullscreen mode.");
      setLockedOut(true);
      toast("Please allow fullscreen mode in your browser to continue.", "error");
    }
  }, [flushProctor, screenShareRequired, screenShareState, startEntireScreenShare, toast]);

  useEffect(() => {
    return () => releaseScreenShare();
  }, [releaseScreenShare]);

  // Browser exam lockdown: require fullscreen, block shortcuts/back, warn on close & record every attempt
  useEffect(() => {
    if (isMobile || !interview?._id || interview.status === "completed") return;

    const recordAttempt = (type, detail, lockScreen = false, useKeepalive = false) => {
      if (completedRef.current || !proctorEnabled) return;
      const now = Date.now();
      if (type !== "close_attempt" && now - lastLockLogRef.current < 1500) {
        if (lockScreen) setLockedOut(true);
        return;
      }
      lastLockLogRef.current = now;
      const ev = {
        type,
        at: new Date().toISOString(),
        durationSec: 0,
        confidence: 1,
        detail,
        questionIndex: questionMetaRef.current.questionIndex,
        questionTopic: questionMetaRef.current.questionTopic,
      };
      if (testMode) setTestEvents((prev) => [ev, ...prev].slice(0, 12));
      if (useKeepalive) {
        flushProctorKeepalive([ev]);
      } else {
        eventQueueRef.current.push(ev);
        flushProctor();
      }
      if (lockScreen) {
        registerEscapeViolation(detail);
      } else {
        const next = escapeCountRef.current + 1;
        escapeCountRef.current = next;
        setEscapeCount(next);
        if (next >= 3) {
          toast("Maximum integrity violations (3/3) reached. Ending interview.", "error");
          submitFinish("violation_limit");
        }
      }
    };

    if (proctorEnabled && !document.fullscreenElement) {
      setLockReason("Fullscreen mode is required to view and answer questions.");
      setLockedOut(true);
    }

    const onFullscreenChange = () => {
      if (!proctorEnabled || completedRef.current || selectingScreenRef.current) return;
      if (!document.fullscreenElement) {
        recordAttempt(
          "fullscreen_exit",
          "Exited fullscreen mode — attempt recorded.",
          true
        );
      } else {
        setLockedOut(false);
        setLockReason("");
        flushProctor();
      }
    };

    const onBeforeUnload = (e) => {
      if (completedRef.current) return;
      if (proctorEnabled) {
        recordAttempt("close_attempt", "Attempted to close or reload the browser", false, true);
        flushProctorKeepalive([], true);
      }
      e.preventDefault();
      e.returnValue = "";
      return "";
    };

    try {
      window.history.pushState({ verityLock: true }, "", window.location.href);
    } catch {}

    const onPopState = () => {
      if (completedRef.current) return;
      try {
        window.history.pushState({ verityLock: true }, "", window.location.href);
      } catch {}
      if (proctorEnabled) {
        recordAttempt("close_attempt", "Browser back navigation blocked", true);
      }
      toast("Leaving the interview via browser navigation is locked.", "error");
    };

    const onKeyDown = (e) => {
      if (!proctorEnabled || completedRef.current) return;
      const k = (e.key || "").toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const inEditor =
        e.target?.tagName === "TEXTAREA" || e.target?.tagName === "INPUT";
      const isDevTools =
        e.key === "F12" ||
        (mod && e.shiftKey && ["i", "j", "c", "k"].includes(k));
      // Inside the technical code editor allow Ctrl+C / Ctrl+X; handle external Ctrl+V with a paste block without 3-strike auto-exit
      if (inEditor && mod && ["c", "x"].includes(k) && !e.shiftKey) {
        return;
      }
      if (inEditor && mod && k === "v" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        toast("Pasting external code/text is disabled in the technical editor.", "error");
        return;
      }
      const isBlockedNav =
        e.key === "F5" ||
        e.key === "F11" ||
        e.key === "PrintScreen" ||
        (e.altKey && k === "tab") ||
        (mod && ["r", "t", "n", "w", "u", "p", "s", "c", "v", "x"].includes(k));

      if (isDevTools || isBlockedNav) {
        e.preventDefault();
        e.stopPropagation();
        const label = isDevTools ? "DevTools shortcut blocked" : `Blocked key/shortcut (${e.key})`;
        recordAttempt("shortcut_attempt", label, false);
        toast(`${label} — attempt recorded.`, "error");
      }
    };

    const onContextMenu = (e) => {
      if (!proctorEnabled || completedRef.current) return;
      e.preventDefault();
    };

    const onClipboardBlock = (e) => {
      if (!proctorEnabled || completedRef.current) return;
      const inEditor = e.target?.tagName === "TEXTAREA" || e.target?.tagName === "INPUT";
      if (inEditor && (e.type === "copy" || e.type === "cut")) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === "paste" || e.type === "drop") {
        toast("Pasting or dropping external content is disabled during the interview.", "error");
      }
    };

    const origWindowOpen = window.open;
    if (proctorEnabled) {
      window.open = () => null;
    }

    const focusGeomTimer = setInterval(() => {
      if (
        !proctorEnabled ||
        completedRef.current ||
        lockedOutRef.current ||
        selectingScreenRef.current ||
        Date.now() < focusGraceUntilRef.current
      ) {
        return;
      }
      if (screenShareRequired && !screenStreamRef.current) return;
      if (document.fullscreenElement && window.screen?.availWidth) {
        const wRatio = window.outerWidth / window.screen.availWidth;
        const hRatio = window.outerHeight / window.screen.availHeight;
        if (wRatio < 0.88 || hRatio < 0.86) {
          recordAttempt(
            "window_resize",
            `Split-screen or resized window (${window.outerWidth}x${window.outerHeight})`,
            true
          );
        }
      }
    }, 1000);

    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("copy", onClipboardBlock, true);
    window.addEventListener("cut", onClipboardBlock, true);
    window.addEventListener("paste", onClipboardBlock, true);
    window.addEventListener("dragstart", onClipboardBlock, true);
    window.addEventListener("drop", onClipboardBlock, true);

    return () => {
      clearInterval(focusGeomTimer);
      window.open = origWindowOpen;
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("copy", onClipboardBlock, true);
      window.removeEventListener("cut", onClipboardBlock, true);
      window.removeEventListener("paste", onClipboardBlock, true);
      window.removeEventListener("dragstart", onClipboardBlock, true);
      window.removeEventListener("drop", onClipboardBlock, true);
    };
  }, [isMobile, interview?._id, interview?.status, proctorEnabled, screenShareRequired, screenShareState, testMode, flushProctor, flushProctorKeepalive, registerEscapeViolation, submitFinish, toast]);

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
    if (ringRef.current) ringRef.current.style.transform = "scale(1)";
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
        if (codeSnippetRef.current?.trim()) {
          form.append("codeSnippet", codeSnippetRef.current.trim());
        }

        const r = await api(`/api/interviews/${id}/answer-voice`, { method: "POST", body: form });
        if (r.transcript) {
          setLiveCaption(r.transcript);
          toast(`Transcribed: "${r.transcript.slice(0, 80)}${r.transcript.length > 80 ? "..." : ""}"`, "info");
        }
        if (r.status === "completed") {
          const pendingEvents = proctorEnabled ? eventQueueRef.current.splice(0, 50) : [];
          completedRef.current = true;
          setSessionEnded(true);
          exitFullscreenSafe();
          releaseMic();
          releaseScreenShare();
          if (proctorEnabled) {
            await api(`/api/interviews/${id}/proctor`, {
              method: "POST",
              body: {
                enabled: true,
                calibrated: calibratedRef.current,
                events: pendingEvents,
                liveState: buildLiveState(false),
              },
            }).catch(() => {});
          }
          navigate(`/interview/${id}/report${testMode ? "?test=1" : ""}`, { replace: true });
          return;
        }
        await load();
      } catch (err) {
        setError(err.message);
        toast("Voice upload failed — tap 'Replay question & answer' to try again.", "error");
        setAiState("idle");
      } finally {
        submittingVoiceRef.current = false;
        setBusy(false);
      }
    },
    [buildLiveState, id, exitFullscreenSafe, load, navigate, proctorEnabled, releaseMic, releaseScreenShare, testMode, toast]
  );

  const submitVoiceRef = useRef(submitVoiceBlob);
  submitVoiceRef.current = submitVoiceBlob;
  const skipTtsActionRef = useRef(null);

  useEffect(() => {
    if (effectiveBlocked || sessionEnded) {
      stopVoiceSession();
      setAiState("idle");
    }
  }, [effectiveBlocked, sessionEnded, stopVoiceSession]);

  // Voice Q&A lifecycle: zero 60fps React re-renders (ringRef updated directly via DOM)
  useEffect(() => {
    if (isMobile || !effectiveVoiceMode || !current || busy || effectiveBlocked || sessionEnded) return;

    let cancelled = false;
    let listeningStarted = false;
    let stopIgnored = false;
    let rafId = null;
    let chunks = [];
    let speakTimer = null;
    let afterSpeakTimer = null;

    const cleanupSpeech = () => {
      clearTimeout(speakTimer);
      clearTimeout(afterSpeakTimer);
      speakTimer = null;
      afterSpeakTimer = null;
      if (utteranceRef.current) {
        utteranceRef.current.onend = null;
        utteranceRef.current.onerror = null;
        utteranceRef.current = null;
      }
      try {
        window.speechSynthesis?.cancel();
      } catch {}
    };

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
        const audioTrack = micStreamRef.current.getAudioTracks()[0];
        if (audioTrack) {
          audioTrack.addEventListener("ended", () => {
            if (completedRef.current) return;
            eventQueueRef.current.push({
              type: "mic_lost",
              at: new Date().toISOString(),
              durationSec: 0,
              confidence: 1,
              detail: "Microphone disconnected during interview",
              questionIndex: questionMetaRef.current.questionIndex,
              questionTopic: questionMetaRef.current.questionTopic,
            });
            flushProctor();
            if (proctorEnabled) setMicBlocked(true);
          });
        }
      }
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtxRef.current.state === "suspended") {
        await audioCtxRef.current.resume().catch(() => {});
      }
      if (
        proctorEnabled &&
        micStreamRef.current &&
        audioCtxRef.current &&
        proctorAudioRef.current?.stream !== micStreamRef.current
      ) {
        try {
          proctorAudioRef.current?.source?.disconnect();
          const pSource = audioCtxRef.current.createMediaStreamSource(micStreamRef.current);
          const pAnalyser = audioCtxRef.current.createAnalyser();
          pAnalyser.fftSize = 256;
          pSource.connect(pAnalyser);
          proctorAudioRef.current = {
            stream: micStreamRef.current,
            source: pSource,
            analyser: pAnalyser,
            data: new Uint8Array(pAnalyser.frequencyBinCount),
          };
        } catch {}
      }
      return { stream: micStreamRef.current, audioCtx: audioCtxRef.current };
    };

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
      if (cancelled || listeningStarted) return;
      listeningStarted = true;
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
        let lastMeterAt = 0;
        let lastCountdown = null;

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
          if (cancelled || stopIgnored || suppressAutoVoiceRef.current) {
            suppressAutoVoiceRef.current = false;
            return;
          }
          const durationSec = (Date.now() - startedAt) / 1000;
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          const wasTimeout = timerExpiredRef.current;
          timerExpiredRef.current = false;
          if (blob.size >= 1500 && hasSpoken) {
            submitVoiceRef.current(blob, current._id, durationSec, pauses);
          } else if (wasTimeout) {
            setAiState("idle");
            setError("Time budget reached before a clear answer was recorded. Click 'Replay question & answer' (+45s) or use the code scratchpad.");
          } else {
            setAiState("idle");
            setError(
              proctorEnabled
                ? "No clear speech detected. Click 'Replay question & answer' to try again."
                : "No clear speech detected. Click 'Replay question & answer' or switch to typing."
            );
          }
        };

        recorder.start();

        const tick = (frameTs) => {
          if (cancelled) return;
          rafId = requestAnimationFrame(tick);

          // Throttle meter & VAD checks to ~15 FPS so UI stays silky smooth
          if (frameTs - lastMeterAt < 66) return;
          lastMeterAt = frameTs;

          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          const lvl = Math.min(100, Math.round(avg * 2.6));

          if (ringRef.current) {
            const scale = 1 + Math.min(0.24, (lvl / 100) * 0.24);
            ringRef.current.style.transform = `scale(${scale.toFixed(3)})`;
            ringRef.current.closest(".orb-wrap")?.style.setProperty("--mic-lvl", Math.min(1, lvl / 85).toFixed(3));
          }

          const now = Date.now();
          if (now - startedAt < 400) {
            noiseSamples.push(lvl);
            if (noiseSamples.length >= 4) {
              const base = noiseSamples.reduce((a, b) => a + b, 0) / noiseSamples.length;
              threshold = Math.min(42, Math.max(15, Math.round(base + 9)));
            }
          }

          const isTech = current?.round === "technical";
          const silenceLimitMs = isTech ? 4200 : 3200;
          const typingScratchpad = now < scratchTypingUntilRef.current;

          if (typingScratchpad) {
            lastSpeechAt = now;
            if (lastCountdown !== null) {
              lastCountdown = null;
              setSilenceCountdown(null);
            }
          } else if (lvl >= threshold) {
            speechFrames += 1;
            if (speechFrames >= 3) hasSpoken = true;
            if (inPause && hasSpoken) pauses += 1;
            inPause = false;
            lastSpeechAt = now;
            if (lastCountdown !== null) {
              lastCountdown = null;
              setSilenceCountdown(null);
            }
          } else if (hasSpoken) {
            const silentMs = now - lastSpeechAt;
            if (silentMs >= 1400) inPause = true;
            if (silentMs >= 1600) {
              const rem = Math.max(0, Math.ceil((silenceLimitMs - silentMs) / 1000));
              if (rem !== lastCountdown) {
                lastCountdown = rem;
                setSilenceCountdown(rem);
              }
            }
            if (silentMs >= silenceLimitMs && recorder.state === "recording") {
              recorder.stop();
            }
          }
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setAiState("idle");
        if (proctorEnabled) {
          setMicBlocked(true);
        } else {
          setVoiceMode(false);
          toast("Microphone unavailable — switched to typing mode.", "info");
        }
      }
    };

    // Assign cleanup & skip hooks BEFORE async audio/TTS begins so Stop/Skip always tears down cleanly
    voiceCleanupRef.current = () => {
      cancelled = true;
      stopIgnored = true;
      cleanupSpeech();
      cancelAnimationFrame(rafId);
      try {
        if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      } catch {}
    };
    skipTtsActionRef.current = () => {
      cleanupSpeech();
      startListening();
    };

    ensureAudio()
      .then(({ audioCtx }) => {
        if (cancelled) return;
        if ("speechSynthesis" in window) {
          setAiState("speaking");
          window.speechSynthesis.cancel();
          wakeAudioOutput(audioCtx);
          speakTimer = setTimeout(() => {
            if (cancelled || listeningStarted) return;
            const u = new SpeechSynthesisUtterance(current.text);
            const voices = window.speechSynthesis.getVoices?.() || [];
            const enVoice =
              voices.find((v) => v.lang?.startsWith("en") && v.localService) ||
              voices.find((v) => v.lang?.startsWith("en"));
            if (enVoice) u.voice = enVoice;
            u.rate = 0.96;
            const finishSpeak = () => {
              if (utteranceRef.current) {
                utteranceRef.current.onend = null;
                utteranceRef.current.onerror = null;
              }
              afterSpeakTimer = setTimeout(() => {
                if (!cancelled) startListening();
              }, 350);
            };
            u.onend = finishSpeak;
            u.onerror = finishSpeak;
            utteranceRef.current = u;
            window.speechSynthesis.resume?.();
            window.speechSynthesis.speak(u);
          }, 400);
        } else {
          startListening();
        }
      })
      .catch(() => {
        setAiState("idle");
        if (proctorEnabled) {
          setMicBlocked(true);
        } else {
          setVoiceMode(false);
          toast("Microphone unavailable — switched to typing mode.", "info");
        }
      });

    return () => {
      skipTtsActionRef.current = null;
      stopVoiceSession();
    };
  }, [isMobile, effectiveVoiceMode, proctorEnabled, current?._id, busy, effectiveBlocked, sessionEnded, voiceRetryKey, stopVoiceSession, toast]);

  function finishVoiceEarly() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  function skipTtsNow() {
    if (skipTtsActionRef.current) {
      skipTtsActionRef.current();
      return;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  }

  if (isMobile) {
    return <DesktopRequired title="Switch to a laptop or desktop to give this interview" />;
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
        body: { questionId: current._id, answer, codeSnippet },
      });
      try {
        if (draftKey) localStorage.removeItem(draftKey);
      } catch {}
      setAnswer("");
      if (r.status === "completed") {
        const pendingEvents = proctorEnabled ? eventQueueRef.current.splice(0, 50) : [];
        completedRef.current = true;
        setSessionEnded(true);
        exitFullscreenSafe();
        releaseMic();
        releaseScreenShare();
        if (proctorEnabled) {
          await api(`/api/interviews/${id}/proctor`, {
            method: "POST",
            body: {
              enabled: true,
              calibrated: calibratedRef.current,
              events: pendingEvents,
              liveState: buildLiveState(false),
            },
          }).catch(() => {});
        }
        navigate(`/interview/${id}/report${testMode ? "?test=1" : ""}`, { replace: true });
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

  async function submitTechnicalWritten() {
    if (!current || !codeSnippet.trim() || busy) return;
    setError("");
    setBusy(true);
    try {
      suppressAutoVoiceRef.current = true;
      stopVoiceSession();
      setAiState("processing");
      const r = await api(`/api/interviews/${id}/answer`, {
        method: "POST",
        body: {
          questionId: current._id,
          answer: codeSnippet.trim(),
          codeSnippet: codeSnippet.trim(),
        },
      });
      try {
        if (draftKey) localStorage.removeItem(draftKey);
        if (codeDraftKey) localStorage.removeItem(codeDraftKey);
      } catch {}
      setCodeSnippet("");
      if (r.status === "completed") {
        const pendingEvents = proctorEnabled ? eventQueueRef.current.splice(0, 50) : [];
        completedRef.current = true;
        setSessionEnded(true);
        exitFullscreenSafe();
        releaseMic();
        releaseScreenShare();
        if (proctorEnabled) {
          await api(`/api/interviews/${id}/proctor`, {
            method: "POST",
            body: {
              enabled: true,
              calibrated: calibratedRef.current,
              events: pendingEvents,
              liveState: buildLiveState(false),
            },
          }).catch(() => {});
        }
        navigate(`/interview/${id}/report${testMode ? "?test=1" : ""}`, { replace: true });
        return;
      }
      await load();
    } catch (err) {
      setError(err.message);
      setAiState("idle");
      toast(err.message, "error");
    } finally {
      suppressAutoVoiceRef.current = false;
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
    await submitFinish("");
  }

  const orbLabel =
    aiState === "speaking"
      ? "Reading question..."
      : aiState === "listening"
      ? silenceCountdown != null
        ? `Finishing in ${silenceCountdown}s...`
        : "Listening..."
      : aiState === "processing"
      ? "Processing answer..."
      : "Ready";

  return (
    <div className="interview-studio-wrap">
      <div className="interview-room-shell">
      <header className="topbar sticky-nav room-topbar">
        <div className="row" style={{ alignItems: "center", gap: 14 }}>
          <span className="brand-link">
            <VerityLogo size={24} />
            <span className="brand">Verity</span>
          </span>
          <span className="muted small hide-mobile">{interview.role}</span>
          {testMode && <span className="chip warn">Test Mode</span>}
          {interview.isPractice && !testMode && <span className="chip accent">Practice</span>}
        </div>

        <div className="row" style={{ alignItems: "center", gap: 10 }}>
          <span className="muted small">
            {isConversational
              ? `Q${answeredCount + 1} / ~${Math.max(interview.questions.length, interview.plannedTotal || interview.questions.length)}`
              : `Q${answeredCount + 1}/${interview.questions.length}`}
          </span>
          {questionSecLeft != null && (
            <span
              className={`chip ${questionSecLeft <= 20 ? "warn" : "accent"}`}
              title="Remaining time budget for this question"
            >
              {Math.floor(questionSecLeft / 60)}:{String(questionSecLeft % 60).padStart(2, "0")} left
            </span>
          )}
          <span className="timer-pill" title="Total elapsed interview time">
            {String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:
            {String(elapsedSec % 60).padStart(2, "0")}
          </span>
          {!proctorEnabled && (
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
          )}
          <button className="btn danger small-btn" onClick={endInterview} disabled={busy}>
            End Interview
          </button>
        </div>
      </header>

      {tabConflict && (
        <div className="error">
          This interview appears to be open in another tab. Close the other tab to avoid losing answers or triggering flags.
        </div>
      )}

      {proctorEnabled && lockedOut && (
        <div className="modal-back" style={{ zIndex: 90 }} role="dialog" aria-modal="true">
          <div className="modal stack">
            <div className="round-title" style={{ marginTop: 0, color: "var(--danger)" }}>
              Interview Lockdown
            </div>
            <h3 style={{ margin: 0 }}>
              {screenBlocked ? "Full-Monitor Screen Share & Fullscreen Required" : "Fullscreen mode required"}
            </h3>
            <p className="muted" style={{ margin: 0 }}>
              {lockReason || "Stay inside fullscreen mode without switching tabs or windows during the interview."}
            </p>
            {screenError && <div className="error" style={{ marginBottom: 0 }}>{screenError}</div>}
            {escapeCount > 0 && (
              <div className="error" style={{ marginBottom: 0 }}>
                Violation strike: <strong>{escapeCount} / 3</strong> (auto-submits on 3rd strike)
              </div>
            )}
            <div className="actions" style={{ justifyContent: "flex-end", marginTop: 6 }}>
              <button type="button" className="btn ghost danger small-btn" onClick={endInterview} disabled={busy}>
                End interview
              </button>
              <button type="button" className="btn" onClick={enterFullscreen}>
                {screenBlocked ? "Share Entire Screen & Resume" : "Return to fullscreen & resume"}
              </button>
            </div>
          </div>
        </div>
      )}

      {screenBlocked && !lockedOut && (
        <div className="modal-back" style={{ zIndex: 89 }} role="dialog" aria-modal="true">
          <div className="modal stack">
            <div className="round-title" style={{ marginTop: 0, color: "var(--danger)" }}>
              Screen Proctoring Required
            </div>
            <h3 style={{ margin: 0 }}>Share your entire monitor to continue</h3>
            <p className="muted" style={{ margin: 0 }}>
              Just like Safe Exam Browser, this live session verifies your entire screen (choose <strong>Entire Screen</strong>, not a tab or window). Questions stay hidden until sharing is active.
            </p>
            {screenError && <div className="error" style={{ marginBottom: 0 }}>{screenError}</div>}
            <div className="actions" style={{ justifyContent: "flex-end", marginTop: 6 }}>
              <button type="button" className="btn ghost danger small-btn" onClick={endInterview} disabled={busy}>
                End interview
              </button>
              <button type="button" className="btn" onClick={enterFullscreen}>
                Share Entire Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {cameraBlocked && !lockedOut && (
        <div className="modal-back" style={{ zIndex: 89 }} role="dialog" aria-modal="true">
          <div className="modal stack">
            <div className="round-title" style={{ marginTop: 0, color: "var(--danger)" }}>
              Camera Required
            </div>
            <h3 style={{ margin: 0 }}>Video feed unavailable</h3>
            <p className="muted" style={{ margin: 0 }}>
              Live interviews cannot proceed without an active webcam stream. Restore camera access in your browser bar and retry.
            </p>
            <div className="actions" style={{ justifyContent: "flex-end", marginTop: 6 }}>
              <button type="button" className="btn ghost danger small-btn" onClick={endInterview} disabled={busy}>
                End interview
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setCameraState("loading");
                  setCameraRetryKey((k) => k + 1);
                }}
              >
                Retry camera
              </button>
            </div>
          </div>
        </div>
      )}

      {proctorEnabled && micBlocked && !lockedOut && !cameraBlocked && (
        <div className="modal-back" style={{ zIndex: 88 }} role="dialog" aria-modal="true">
          <div className="modal stack">
            <div className="round-title" style={{ marginTop: 0, color: "var(--danger)" }}>
              Microphone Required
            </div>
            <h3 style={{ margin: 0 }}>Microphone unavailable</h3>
            <p className="muted" style={{ margin: 0 }}>
              Live company interviews require an active microphone for voice answers. Allow microphone access in your browser bar and retry.
            </p>
            <div className="actions" style={{ justifyContent: "flex-end", marginTop: 6 }}>
              <button type="button" className="btn ghost danger small-btn" onClick={endInterview} disabled={busy}>
                End interview
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  releaseMic();
                  setMicBlocked(false);
                  setVoiceRetryKey((k) => k + 1);
                }}
              >
                Retry microphone
              </button>
            </div>
          </div>
        </div>
      )}

      {gradingStage > 0 && (
        <div className="modal-back" style={{ zIndex: 105 }} role="status" aria-live="polite">
          <div className="modal stack">
            <div className="round-title" style={{ marginTop: 0 }}>Finalizing Session</div>
            <h3 style={{ margin: 0 }}>Evaluating your interview...</h3>
            <div className="stack" style={{ gap: 8 }}>
              <div className={`grading-step ${gradingStage > 1 ? "done" : "active"}`}>
                <span>{gradingStage > 1 ? "✓" : "●"}</span>
                <span>Analyzing speech transcript &amp; pacing</span>
              </div>
              <div className={`grading-step ${gradingStage > 2 ? "done" : gradingStage === 2 ? "active" : ""}`}>
                <span>{gradingStage > 2 ? "✓" : "●"}</span>
                <span>Scoring technical, clarity &amp; behavioral rubric</span>
              </div>
              <div className={`grading-step ${gradingStage === 3 ? "active" : ""}`}>
                <span>●</span>
                <span>Sealing proctored integrity log &amp; scorecard</span>
              </div>
            </div>
          </div>
        </div>
      )}

      <main className={`interview-center-stage ${effectiveBlocked ? "interview-blur-locked" : ""}`}>
        {current ? (
          <div className={`card glass-card room-card-hero stack cinema-stage ${aiState === "listening" ? "cinema-listening" : ""}`}>
            <div key={current._id} className={`room-question-dock q-morph ${proctorEnabled ? "room-prompt-locked" : ""}`}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div className="row" style={{ alignItems: "center", gap: 8 }}>
                  <div className="round-title" style={{ margin: 0 }}>
                    {isConversational ? "Live Conversation" : ROUND_LABEL[current.round]}
                  </div>
                  {isConversational && <span className="chip accent">Adaptive AI</span>}
                </div>
                {!isConversational && (
                  <div className="round-stepper">
                    {["hr", "technical", "behavioral"]
                      .filter((r) => interview.questions.some((q) => q.round === r))
                      .map((r) => {
                        const rQs = interview.questions.filter((q) => q.round === r);
                        const allDone = rQs.every((q) => q.answered);
                        const isCurr = current.round === r;
                        return (
                          <span
                            key={r}
                            className={`step-pill ${allDone ? "done" : isCurr ? "current" : ""}`}
                          >
                            {r === "hr" ? "HR" : r === "technical" ? "Technical" : "Behavioral"}
                          </span>
                        );
                      })}
                  </div>
                )}
              </div>
              <h2 className="q-text" style={{ margin: "6px 0 0" }}>{current.text}</h2>
            </div>

            {roundBanner && (
              <div className="round-banner" role="status">
                <strong>{roundBanner}</strong>
                <button
                  type="button"
                  className="btn ghost small-btn"
                  onClick={() => setRoundBanner("")}
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className={`interview-split-stage stage-enlarged ${proctorEnabled ? "" : "single"}`}>
              {proctorEnabled && !sessionEnded && (
                <div className="stage-tile stage-tile-enlarged">
                  <div className="stage-tile-head">
                    <span className="kicker">Your Camera</span>
                  </div>
                  <ErrorBoundary
                    title="Camera monitor"
                    fallback={(err, retry) => (
                      <div className="stack" style={{ padding: 14, width: "100%" }}>
                        <p className="muted small" style={{ margin: 0 }}>
                          Camera proctoring paused ({err?.message || "device error"}). Voice interview and End Interview remain unaffected.
                        </p>
                        <button
                          type="button"
                          className="btn ghost small-btn"
                          onClick={() => {
                            setCameraRetryKey((k) => k + 1);
                            retry();
                          }}
                        >
                          Reconnect camera
                        </button>
                      </div>
                    )}
                  >
                    <ProctorMonitor
                      variant="stage"
                      retryKey={cameraRetryKey}
                      onStatusChange={onProctorStatus}
                      onEvent={onProctorEvent}
                      onSnapshot={onProctorSnapshot}
                      getAudioTelemetry={getAudioTelemetry}
                      canCheckFocus={canCheckFocus}
                    />
                  </ErrorBoundary>
                </div>
              )}

              <div className="stage-tile stage-tile-enlarged">
                <div className="stage-tile-head">
                  <span className="kicker">Verity AI</span>
                  <span className="chip accent">{effectiveVoiceMode ? aiState : "typing"}</span>
                </div>

                <ErrorBoundary
                  title="Voice AI module"
                  fallback={(err, retry) => (
                    <div className="stack" style={{ width: "100%", padding: 12 }}>
                      <p className="muted small" style={{ margin: 0 }}>
                        Voice renderer paused ({err?.message || "audio error"}). Type your response below or retry voice; proctoring and End Interview stay active.
                      </p>
                      <button type="button" className="btn ghost small-btn" onClick={retry}>Retry voice UI</button>
                      <form onSubmit={submit} className="stack" style={{ width: "100%" }}>
                        <textarea
                          rows={5}
                          placeholder="Type your answer..."
                          value={answer}
                          onChange={(e) => onAnswerChange(e.target.value)}
                          required
                        />
                        <button className="btn" disabled={busy || !answer.trim()}>
                          {busy ? "Saving your answer..." : "Submit answer"}
                        </button>
                      </form>
                    </div>
                  )}
                >
                  {effectiveVoiceMode ? (
                    <div className="stack" style={{ alignItems: "center", width: "100%", gap: 16 }}>
                      <div className="orb-enlarged-wrap">
                        <AiOrb state={aiState} ringRef={ringRef} label={orbLabel} />
                      </div>
                      {liveCaption && (
                        <div className="answer-box" style={{ width: "100%", margin: 0 }}>
                          {liveCaption.split(/(\s+)/).map((tok, i) =>
                            /^\s+$/.test(tok) ? (
                              tok
                            ) : (
                              <span
                                key={`${i}-${tok}`}
                                className="caption-word"
                                style={{ animationDelay: `${Math.min(i, 24) * 18}ms` }}
                              >
                                {tok}
                              </span>
                            )
                          )}
                        </div>
                      )}
                      {error && <div className="error" style={{ width: "100%", margin: 0 }}>{error}</div>}
                      <div className="actions" style={{ justifyContent: "center" }}>
                        {aiState === "speaking" && (
                          <button type="button" className="btn ghost small-btn" onClick={skipTtsNow}>
                            Skip AI voice &amp; answer now
                          </button>
                        )}
                        {aiState === "listening" && (
                          <button type="button" className="btn" onClick={finishVoiceEarly}>
                            Done speaking
                          </button>
                        )}
                        {aiState === "idle" && !busy && (
                          <button
                            type="button"
                            className="btn ghost small-btn"
                            onClick={() => {
                              setError("");
                              timeoutHandledRef.current = false;
                              setQuestionSecLeft((s) => (!s || s <= 0 ? 45 : s));
                              setVoiceRetryKey((k) => k + 1);
                            }}
                          >
                            Replay question &amp; answer
                          </button>
                        )}
                        {current.round === "technical" && !current.requiresCode && !scratchpadOpen && (
                          <button
                            type="button"
                            className="btn ghost small-btn"
                            onClick={() => setScratchpadOpen(true)}
                          >
                            Open code scratchpad
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={submit} className="stack" style={{ width: "100%" }}>
                      <textarea
                        rows={7}
                        placeholder="Type your answer..."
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
                </ErrorBoundary>
              </div>
            </div>

            {current.round === "technical" && scratchpadOpen && (
              <div className="room-code-dock stack" style={{ gap: 6 }}>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <label className="small muted" style={{ margin: 0 }}>
                    Code / SQL / Written Technical Answer (speak aloud OR type &amp; submit directly for coding problems)
                  </label>
                  <div className="row" style={{ gap: 10, alignItems: "center" }}>
                    <span className="muted small" style={{ margin: 0 }}>
                      Time budget: {Math.round(questionBudgetSec / 60)} min · Silence timer pauses while typing
                    </span>
                    {!current.requiresCode && !codeSnippet.trim() && (
                      <button
                        type="button"
                        className="btn ghost small-btn"
                        onClick={() => setScratchpadOpen(false)}
                      >
                        Hide
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={6}
                  className="mono"
                  style={{ fontSize: "0.88rem", lineHeight: 1.45, marginBottom: 0 }}
                  placeholder="// Type your code snippet, SQL query, algorithm, or written technical answer here..."
                  value={codeSnippet}
                  onPaste={(e) => {
                    if (proctorEnabled) {
                      e.preventDefault();
                      toast("Pasting external code/text is disabled in the technical editor.", "error");
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setCodeSnippet(nextVal);
                    if (codeDraftKey) {
                      try {
                        if (nextVal) localStorage.setItem(codeDraftKey, nextVal);
                        else localStorage.removeItem(codeDraftKey);
                      } catch {}
                    }
                    scratchTypingUntilRef.current = Date.now() + 4500;
                  }}
                />
                {effectiveVoiceMode && codeSnippet.trim().length > 0 && (
                  <div className="actions" style={{ justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn ghost small-btn"
                      disabled={busy}
                      onClick={submitTechnicalWritten}
                    >
                      {busy ? "Evaluating..." : "Submit written code / answer →"}
                    </button>
                  </div>
                )}
              </div>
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

        {testMode && testEvents.length > 0 && (
          <div className="card stack" style={{ marginTop: 14, marginBottom: 0 }}>
            <div className="round-title" style={{ marginTop: 0 }}>Test Mode — Live Flagged Events</div>
            {testEvents.map((ev, idx) => (
              <div className="list-item" key={idx}>
                <span><strong>{ev.type}</strong> — {ev.detail}</span>
                <span className="muted small" style={{ margin: 0 }}>{new Date(ev.at).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        )}
      </main>
      </div>
    </div>
  );
}
