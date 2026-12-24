import { DrawingUtils, FaceLandmarker, FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";
import { extractGazeFeatures, getActiveGazeModel, predictGaze } from "./gazeModel";

const LOCAL_WASM_URL = "/wasm";
const CDN_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const OBJECT_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

let visionPromise = null;
async function loadModels() {
  if (!visionPromise) {
    visionPromise = (async () => {
      let fileset;
      try {
        fileset = await FilesetResolver.forVisionTasks(LOCAL_WASM_URL);
      } catch {
        fileset = await FilesetResolver.forVisionTasks(CDN_WASM_URL);
      }

      const baseOpts = (delegate) => ({
        baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
        runningMode: "VIDEO",
        numFaces: 3,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });

      let faceLandmarker;
      try {
        faceLandmarker = await FaceLandmarker.createFromOptions(fileset, baseOpts("GPU"));
      } catch {
        faceLandmarker = await FaceLandmarker.createFromOptions(fileset, baseOpts("CPU"));
      }

      let objectDetector = null;
      try {
        objectDetector = await ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: OBJECT_MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          scoreThreshold: 0.28,
          categoryAllowlist: ["cell phone"],
          maxResults: 3,
        });
      } catch {}

      return { faceLandmarker, objectDetector };
    })().catch((err) => {
      visionPromise = null;
      throw err;
    });
  }
  return visionPromise;
}

function avgPts(landmarks, indices) {
  let x = 0;
  let y = 0;
  let count = 0;
  for (const idx of indices) {
    const p = landmarks[idx];
    if (p) {
      x += p.x;
      y += p.y;
      count += 1;
    }
  }
  return count ? { x: x / count, y: y / count } : null;
}

function eyeIrisMetrics(landmarks) {
  const nose = landmarks[1];
  const rOuter = landmarks[33];
  const rInner = landmarks[133];
  const lInner = landmarks[362];
  const lOuter = landmarks[263];
  const topHead = landmarks[10];
  const chin = landmarks[152];
  if (!nose || !rOuter || !rInner || !lInner || !lOuter || !topHead || !chin) return null;

  const eyeMidX = (rOuter.x + lOuter.x) / 2;
  const eyeMidY = (rOuter.y + lOuter.y) / 2;
  const faceW = Math.max(0.04, Math.abs(lOuter.x - rOuter.x));
  const faceH = Math.max(0.05, Math.abs(chin.y - topHead.y));
  const yaw = (nose.x - eyeMidX) / faceW;
  const pitch = (nose.y - eyeMidY) / faceH;

  const rIris = avgPts(landmarks, [469, 470, 471, 472]) || landmarks[468];
  const lIris = avgPts(landmarks, [474, 475, 476, 477]) || landmarks[473];
  const rTop = landmarks[159];
  const rBot = landmarks[145];
  const lTop = landmarks[386];
  const lBot = landmarks[374];

  let irisX = 0.5;
  let irisY = 0.5;
  if (rIris && lIris && rTop && rBot && lTop && lBot) {
    const rW = Math.max(0.005, rInner.x - rOuter.x);
    const lW = Math.max(0.005, lOuter.x - lInner.x);
    const rX = (rIris.x - rOuter.x) / rW;
    const lX = (lIris.x - lInner.x) / lW;

    const rH = Math.max(0.003, rBot.y - rTop.y);
    const lH = Math.max(0.003, lBot.y - lTop.y);
    const rY = (rIris.y - rTop.y) / rH;
    const lY = (lIris.y - lTop.y) / lH;

    irisX = (rX + lX) / 2;
    irisY = (rY + lY) / 2;
  }

  return { yaw, pitch, irisX, irisY };
}

function blendshapeGaze(blendshapes) {
  const cats = blendshapes?.[0]?.categories;
  if (!cats?.length) return null;
  const map = Object.create(null);
  for (const c of cats) map[c.categoryName] = c.score;
  const blink = Math.max(map.eyeBlinkLeft || 0, map.eyeBlinkRight || 0);
  return {
    lookLeft: Math.max(map.eyeLookOutLeft || 0, map.eyeLookInRight || 0),
    lookRight: Math.max(map.eyeLookInLeft || 0, map.eyeLookOutRight || 0),
    lookUp: ((map.eyeLookUpLeft || 0) + (map.eyeLookUpRight || 0)) / 2,
    lookDown: ((map.eyeLookDownLeft || 0) + (map.eyeLookDownRight || 0)) / 2,
    blink,
    eyeOpen: Math.max(0, 1 - blink),
  };
}

export async function startProctoring({
  videoEl,
  canvasEl,
  onStatus,
  onGaze,
  onFeatures,
  onWarning,
  onEvent,
}) {
  let stopped = false;
  let stream = null;
  let rafId = null;
  let lastVideoTime = -1;
  let lastFrameAt = 0;
  let lastPhoneCheck = 0;

  let calibrated = false;
  const calibSamples = [];
  let baseline = { yaw: 0, pitch: 0.16, irisX: 0.5, irisY: 0.5 };
  const model = getActiveGazeModel();

  // EMA probabilities to reject single-frame jitter / reading sweeps
  let ema = { on_screen: 1, off_screen_side: 0, looking_down_lap: 0 };
  let awayStartTs = null;
  let downStartTs = null;
  let downGlanceTimes = [];
  let lastDownCounted = 0;
  let lastPatternEmit = 0;
  let lastAwayEmit = 0;
  let noFaceStart = null;
  let lastNoFaceEmit = 0;
  let multiStart = null;
  let lastMultiEmit = 0;
  let lastPhoneEmit = 0;
  let lastTabEmit = 0;

  const emitWarning = (msg) => onWarning?.(msg);

  function handleTabSignal(detail) {
    if (stopped) return;
    const now = Date.now();
    if (now - lastTabEmit < 2500) return;
    lastTabEmit = now;
    emitWarning("Tab or window switch recorded.");
    onEvent?.({
      type: "tab_switch",
      at: new Date().toISOString(),
      durationSec: 0,
      confidence: 1,
      detail,
    });
  }

  const onVisChange = () => {
    if (document.hidden) handleTabSignal("Page hidden / switched tab");
  };
  const onBlur = () => handleTabSignal("Window lost focus");
  document.addEventListener("visibilitychange", onVisChange);
  window.addEventListener("blur", onBlur);

  try {
    onStatus?.({ state: "loading", text: "Starting camera & ML gaze tracker...", calibrated: false });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }
    videoEl.srcObject = stream;
    await videoEl.play().catch(() => {});

    const { faceLandmarker, objectDetector } = await loadModels();
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }

    onStatus?.({
      state: "calibrating",
      text: "Calibrating eyes: look naturally at the screen...",
      calibrated: false,
    });
    const ctx = canvasEl.getContext("2d");
    const drawer = new DrawingUtils(ctx);

    const loop = (now) => {
      if (stopped) return;
      rafId = requestAnimationFrame(loop);

      if (now - lastFrameAt < 90 || videoEl.readyState < 2) return;
      lastFrameAt = now;
      if (videoEl.currentTime === lastVideoTime) return;
      lastVideoTime = videoEl.currentTime;

      if (canvasEl.width !== videoEl.videoWidth || canvasEl.height !== videoEl.videoHeight) {
        canvasEl.width = videoEl.videoWidth || 640;
        canvasEl.height = videoEl.videoHeight || 480;
      }

      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

      let result;
      try {
        result = faceLandmarker.detectForVideo(videoEl, now);
      } catch {
        return;
      }

      const faces = result?.faceLandmarks || [];
      for (const lm of faces) {
        drawer.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, {
          color: "rgba(91, 140, 255, 0.55)",
          lineWidth: 1.5,
        });
        drawer.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, {
          color: "rgba(91, 227, 160, 0.75)",
          lineWidth: 1.2,
        });
        drawer.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, {
          color: "rgba(91, 227, 160, 0.75)",
          lineWidth: 1.2,
        });
        drawer.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS, {
          color: "#5be3a0",
          lineWidth: 1.6,
        });
        drawer.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS, {
          color: "#5be3a0",
          lineWidth: 1.6,
        });
      }

      const ts = Date.now();

      if (faces.length === 0) {
        awayStartTs = null;
        downStartTs = null;
        multiStart = null;
        if (!noFaceStart) noFaceStart = ts;
        if (ts - noFaceStart >= 1500 && ts - lastNoFaceEmit >= 5000) {
          lastNoFaceEmit = ts;
          emitWarning("Face not visible — stay centered in frame.");
          onEvent?.({
            type: "no_face",
            at: new Date().toISOString(),
            durationSec: Math.round((ts - noFaceStart) / 1000),
            confidence: 0.95,
            detail: "No face detected in frame",
          });
        }
        return;
      }
      noFaceStart = null;

      if (faces.length > 1) {
        awayStartTs = null;
        downStartTs = null;
        if (!multiStart) multiStart = ts;
        if (ts - multiStart >= 800 && ts - lastMultiEmit >= 5000) {
          lastMultiEmit = ts;
          emitWarning("Multiple faces detected in frame.");
          onEvent?.({
            type: "multi_face",
            at: new Date().toISOString(),
            durationSec: Math.round((ts - multiStart) / 1000),
            confidence: 0.95,
            detail: `${faces.length} faces detected`,
          });
        }
        return;
      }
      multiStart = null;

      const m = eyeIrisMetrics(faces[0]);
      const bg = blendshapeGaze(result?.faceBlendshapes);

      // Ignore natural blinks so eyelid closing never false-triggers looking_down
      if (bg && bg.blink >= 0.32) {
        onGaze?.("Centered");
        return;
      }

      if (m && !calibrated) {
        calibSamples.push(m);
        if (calibSamples.length >= 16) {
          baseline = {
            yaw: calibSamples.reduce((s, x) => s + x.yaw, 0) / calibSamples.length,
            pitch: calibSamples.reduce((s, x) => s + x.pitch, 0) / calibSamples.length,
            irisX: calibSamples.reduce((s, x) => s + x.irisX, 0) / calibSamples.length,
            irisY: calibSamples.reduce((s, x) => s + x.irisY, 0) / calibSamples.length,
          };
          calibrated = true;
          onStatus?.({
            state: "active",
            text: objectDetector
              ? "ML gaze & phone proctoring active"
              : "ML gaze proctoring active",
            calibrated: true,
          });
        }
      } else if (m && calibrated) {
        const feats = extractGazeFeatures(m, baseline, bg);
        const pred = predictGaze(feats, model);
        onFeatures?.(feats, pred);

        const alpha = 0.32;
        ema = {
          on_screen: ema.on_screen * (1 - alpha) + pred.probs.on_screen * alpha,
          off_screen_side: ema.off_screen_side * (1 - alpha) + pred.probs.off_screen_side * alpha,
          looking_down_lap: ema.looking_down_lap * (1 - alpha) + pred.probs.looking_down_lap * alpha,
        };

        const isDown = ema.looking_down_lap >= 0.7;
        const isSide = ema.off_screen_side >= 0.7;
        const gazeText = isDown
          ? `Looking down (${Math.round(ema.looking_down_lap * 100)}%)`
          : isSide
          ? `Off-screen gaze (${Math.round(ema.off_screen_side * 100)}%)`
          : "Centered";
        onGaze?.(gazeText);

        // Repeated brief downward glances (e.g. phone on lap/thighs)
        if (isDown) {
          if (!downStartTs) downStartTs = ts;
          if (ts - downStartTs >= 550 && ts - lastDownCounted >= 4000) {
            lastDownCounted = ts;
            downGlanceTimes = downGlanceTimes.filter((t) => ts - t <= 300000);
            downGlanceTimes.push(ts);
            if (downGlanceTimes.length >= 3 && ts - lastPatternEmit >= 12000) {
              lastPatternEmit = ts;
              emitWarning(
                `Repeated downward glances (${downGlanceTimes.length}x) — possible off-camera phone/notes.`
              );
              onEvent?.({
                type: "looking_away",
                at: new Date().toISOString(),
                durationSec: 1,
                confidence: Number(ema.looking_down_lap.toFixed(2)),
                detail: `Repeated downward glances (${downGlanceTimes.length}x in 5m — possible lap/phone check)`,
              });
            }
          }
        } else {
          downStartTs = null;
        }

        // Sustained ML-predicted off-screen or downward gaze
        if (isDown || isSide) {
          if (!awayStartTs) awayStartTs = ts;
          const elapsed = ts - awayStartTs;
          const requiredMs = isDown ? 1100 : 1200;
          if (elapsed >= requiredMs && ts - lastAwayEmit >= 4000) {
            lastAwayEmit = ts;
            const conf = isDown ? ema.looking_down_lap : ema.off_screen_side;
            const detail = isDown
              ? `Looking down off-screen (${Math.round(conf * 100)}% conf)`
              : `Looking off-screen (${Math.round(conf * 100)}% conf)`;
            emitWarning(`Gaze alert: ${detail}`);
            onEvent?.({
              type: "looking_away",
              at: new Date().toISOString(),
              durationSec: Math.max(1, Math.round(elapsed / 1000)),
              confidence: Number(conf.toFixed(2)),
              detail,
            });
            awayStartTs = ts;
          }
        } else {
          awayStartTs = null;
        }
      }

      if (objectDetector && ts - lastPhoneCheck >= 700) {
        lastPhoneCheck = ts;
        try {
          const obj = objectDetector.detectForVideo(videoEl, now);
          const phone = (obj?.detections || []).find((d) =>
            (d.categories || []).some((c) => c.categoryName === "cell phone")
          );
          if (phone && ts - lastPhoneEmit >= 5000) {
            lastPhoneEmit = ts;
            const score = phone.categories?.[0]?.score ?? 0.35;
            emitWarning("Phone detected in camera view.");
            onEvent?.({
              type: "phone_detected",
              at: new Date().toISOString(),
              durationSec: 0,
              confidence: Number(score.toFixed(2)),
              detail: `Mobile phone detected (${Math.round(score * 100)}% conf)`,
            });
          }
        } catch {}
      }
    };

    rafId = requestAnimationFrame(loop);
  } catch {
    onStatus?.({
      state: "unavailable",
      text: "Camera/tracker unavailable — tab-switch monitoring active",
      calibrated: false,
    });
  }

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
    document.removeEventListener("visibilitychange", onVisChange);
    window.removeEventListener("blur", onBlur);
    stream?.getTracks().forEach((t) => t.stop());
  };
}
