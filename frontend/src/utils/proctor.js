import { DrawingUtils, FaceLandmarker, FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";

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
      } catch {
        // Phone detector is optional; face, iris & tab tracking continue without it
      }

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

  // Iris centers inside each eye socket (landmarks 469-472 right, 474-477 left)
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
  const lookLeft = Math.max(map.eyeLookOutLeft || 0, map.eyeLookInRight || 0);
  const lookRight = Math.max(map.eyeLookInLeft || 0, map.eyeLookOutRight || 0);
  const lookUp = ((map.eyeLookUpLeft || 0) + (map.eyeLookUpRight || 0)) / 2;
  const lookDown = ((map.eyeLookDownLeft || 0) + (map.eyeLookDownRight || 0)) / 2;
  return { lookLeft, lookRight, lookUp, lookDown };
}

export async function startProctoring({ videoEl, canvasEl, onStatus, onGaze, onWarning, onEvent }) {
  let stopped = false;
  let stream = null;
  let rafId = null;
  let lastVideoTime = -1;
  let lastFrameAt = 0;
  let lastPhoneCheck = 0;

  let calibrated = false;
  const calibSamples = [];
  let baseline = { yaw: 0, pitch: 0.16, irisX: 0.5, irisY: 0.5 };

  let awayChargeMs = 0;
  let downStartTs = null;
  let downGlanceTimes = [];
  let lastDownCounted = 0;
  let lastPatternEmit = 0;
  let lastLoopTs = Date.now();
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
    onStatus?.({ state: "loading", text: "Starting camera & iris tracker...", calibrated: false });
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

    onStatus?.({ state: "calibrating", text: "Calibrating eyes: look straight at the screen...", calibrated: false });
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
      const dt = Math.min(400, Math.max(20, ts - lastLoopTs));
      lastLoopTs = ts;

      if (faces.length === 0) {
        awayChargeMs = 0;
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
        awayChargeMs = 0;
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

      if (m && !calibrated) {
        calibSamples.push(m);
        if (calibSamples.length >= 12) {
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
              ? "Eye, head & phone proctoring active"
              : "Eye & head proctoring active",
            calibrated: true,
          });
        }
      } else if (m && calibrated) {
        const yawDelta = m.yaw - baseline.yaw;
        const pitchDelta = m.pitch - baseline.pitch;
        const irisDx = m.irisX - baseline.irisX;
        const irisDy = m.irisY - baseline.irisY;

        const lookingDownNow =
          pitchDelta > 0.08 || irisDy > 0.085 || (bg && bg.lookDown >= 0.28);

        let reason = "";
        if (Math.abs(yawDelta) > 0.11) {
          reason = "Head turned sideways";
        } else if (pitchDelta > 0.08) {
          reason = "Looking down (head tilted)";
        } else if (pitchDelta < -0.09) {
          reason = "Head tilted up";
        } else if (Math.abs(irisDx) > 0.065) {
          reason = "Eyeballs shifted horizontally";
        } else if (irisDy > 0.085) {
          reason = "Eyeballs looking down";
        } else if (irisDy < -0.09) {
          reason = "Eyeballs looking up";
        } else if (bg) {
          if (bg.lookLeft >= 0.3 || bg.lookRight >= 0.3) {
            reason = "Eyeball glance sideways";
          } else if (bg.lookDown >= 0.28) {
            reason = "Eyeball glance down";
          } else if (bg.lookUp >= 0.3) {
            reason = "Eyeball glance up";
          }
        }

        onGaze?.(reason || "Centered");

        // Track repeated brief downward glances (e.g. phone on lap/thighs)
        if (lookingDownNow) {
          if (!downStartTs) downStartTs = ts;
          if (ts - downStartTs >= 450 && ts - lastDownCounted >= 4000) {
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
                confidence: 0.96,
                detail: `Repeated downward glances (${downGlanceTimes.length}x in 5m — possible lap/phone check)`,
              });
            }
          }
        } else {
          downStartTs = null;
        }

        if (reason) {
          awayChargeMs = Math.min(4000, awayChargeMs + dt);
          if (awayChargeMs >= 650 && ts - lastAwayEmit >= 3000) {
            lastAwayEmit = ts;
            emitWarning(`Gaze alert: ${reason}`);
            onEvent?.({
              type: "looking_away",
              at: new Date().toISOString(),
              durationSec: Math.max(1, Math.round(awayChargeMs / 1000)),
              confidence: 0.92,
              detail: reason,
            });
            awayChargeMs = 0;
          }
        } else {
          awayChargeMs = Math.max(0, awayChargeMs - dt * 0.35);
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
  } catch (err) {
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
