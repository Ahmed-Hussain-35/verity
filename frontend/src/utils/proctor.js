import { DrawingUtils, FaceLandmarker, FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const OBJECT_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

let visionPromise = null;
async function loadModels() {
  if (!visionPromise) {
    visionPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
      let faceLandmarker;
      try {
        faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numFaces: 3,
        });
      } catch {
        faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          numFaces: 3,
        });
      }

      let objectDetector = null;
      try {
        objectDetector = await ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: OBJECT_MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          scoreThreshold: 0.45,
          categoryAllowlist: ["cell phone"],
          maxResults: 2,
        });
      } catch {
        // Phone detector is optional; face & tab tracking continue without it
      }

      return { faceLandmarker, objectDetector };
    })();
  }
  return visionPromise;
}

function gazeRatios(landmarks) {
  const nose = landmarks[1];
  const leftOuter = landmarks[33];
  const rightOuter = landmarks[263];
  const topHead = landmarks[10];
  const chin = landmarks[152];
  if (!nose || !leftOuter || !rightOuter || !topHead || !chin) return null;

  const eyeMidX = (leftOuter.x + rightOuter.x) / 2;
  const eyeMidY = (leftOuter.y + rightOuter.y) / 2;
  const faceW = Math.max(0.05, Math.abs(rightOuter.x - leftOuter.x));
  const faceH = Math.max(0.05, Math.abs(chin.y - topHead.y));

  return {
    yaw: (nose.x - eyeMidX) / faceW,
    pitch: (nose.y - eyeMidY) / faceH,
  };
}

export async function startProctoring({ videoEl, canvasEl, onStatus, onWarning, onEvent }) {
  let stopped = false;
  let stream = null;
  let rafId = null;
  let lastVideoTime = -1;
  let lastFrameAt = 0;
  let lastPhoneCheck = 0;

  let calibrated = false;
  const calibSamples = [];
  let baseline = { yaw: 0, pitch: 0.16 };

  let awayStart = null;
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
    onStatus?.({ state: "loading", text: "Starting camera & face tracker...", calibrated: false });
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

    onStatus?.({ state: "calibrating", text: "Calibrating: look straight at the screen...", calibrated: false });
    const ctx = canvasEl.getContext("2d");
    const drawer = new DrawingUtils(ctx);

    const loop = (now) => {
      if (stopped) return;
      rafId = requestAnimationFrame(loop);

      if (now - lastFrameAt < 100 || videoEl.readyState < 2) return;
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
          lineWidth: 1.5,
        });
        drawer.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS, {
          color: "#5be3a0",
          lineWidth: 1.5,
        });
      }

      const ts = Date.now();

      if (faces.length === 0) {
        awayStart = null;
        multiStart = null;
        if (!noFaceStart) noFaceStart = ts;
        if (ts - noFaceStart >= 2500 && ts - lastNoFaceEmit >= 7000) {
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
        awayStart = null;
        if (!multiStart) multiStart = ts;
        if (ts - multiStart >= 1000 && ts - lastMultiEmit >= 7000) {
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

      const r = gazeRatios(faces[0]);
      if (r && !calibrated) {
        calibSamples.push(r);
        if (calibSamples.length >= 18) {
          baseline = {
            yaw: calibSamples.reduce((s, x) => s + x.yaw, 0) / calibSamples.length,
            pitch: calibSamples.reduce((s, x) => s + x.pitch, 0) / calibSamples.length,
          };
          calibrated = true;
          onStatus?.({ state: "active", text: "Proctoring active", calibrated: true });
        }
      } else if (r && calibrated) {
        const yawDiff = Math.abs(r.yaw - baseline.yaw);
        const pitchDiff = Math.abs(r.pitch - baseline.pitch);
        const lookingAway = yawDiff > 0.24 || pitchDiff > 0.22;

        if (lookingAway) {
          if (!awayStart) awayStart = ts;
          const elapsedSec = (ts - awayStart) / 1000;
          if (elapsedSec >= 3 && ts - lastAwayEmit >= 8000) {
            lastAwayEmit = ts;
            emitWarning("Looking away or down detected.");
            onEvent?.({
              type: "looking_away",
              at: new Date().toISOString(),
              durationSec: Math.round(elapsedSec),
              confidence: 0.9,
              detail: yawDiff > 0.24 ? "Head turned away" : "Looking down/up",
            });
          }
        } else {
          awayStart = null;
        }
      }

      if (objectDetector && ts - lastPhoneCheck >= 2000) {
        lastPhoneCheck = ts;
        try {
          const obj = objectDetector.detectForVideo(videoEl, now);
          const phone = (obj?.detections || []).find((d) =>
            (d.categories || []).some((c) => c.categoryName === "cell phone")
          );
          if (phone && ts - lastPhoneEmit >= 10000) {
            lastPhoneEmit = ts;
            const score = phone.categories?.[0]?.score ?? 0.6;
            emitWarning("Phone detected in camera view.");
            onEvent?.({
              type: "phone_detected",
              at: new Date().toISOString(),
              durationSec: 0,
              confidence: Number(score.toFixed(2)),
              detail: "Mobile phone detected",
            });
          }
        } catch {}
      }
    };

    rafId = requestAnimationFrame(loop);
  } catch {
    onStatus?.({
      state: "unavailable",
      text: "Camera unavailable — tab-switch monitoring active",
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
