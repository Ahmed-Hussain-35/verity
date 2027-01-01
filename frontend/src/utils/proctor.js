import { FaceLandmarker, FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";
import { extractGazeFeatures, getActiveGazeModel, predictGaze } from "./gazeModel";

const LOCAL_WASM_URL = "/wasm";
const CDN_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const LOCAL_FACE_MODEL_URL = "/models/face_landmarker.task";
const CDN_FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const LOCAL_OBJECT_MODEL_URL = "/models/efficientdet_lite0.tflite";
const CDN_OBJECT_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";
const BASELINE_KEY = "verity_gaze_baseline";
export const TEST_CALIBRATION_TTL_MS = 2 * 60 * 60 * 1000;
const VIRTUAL_CAM_RE =
  /\b(obs|snap\s?camera|manycam|camtwist|youcam|xsplit|iriun|droidcam|virtual\s?cam|epoccam)\b/i;

export const MAX_CALIBRATION_BOUNDS = {
  maxPitchDown: 0.115,
  maxIrisDown: 0.18,
  maxIrisCornerDown: 0.068,
  maxLookDown: 0.54,
  maxYawSide: 0.12,
  maxIrisSide: 0.15,
  maxLookSide: 0.44,
};

export function sanitizeBounds(b) {
  if (!b || typeof b !== "object") return undefined;
  return {
    userCalibrated: Boolean(b.userCalibrated),
    eyeballCalibrated: Boolean(b.eyeballCalibrated),
    maxPitchDown: Math.min(MAX_CALIBRATION_BOUNDS.maxPitchDown, Math.max(0.045, Number(b.maxPitchDown) || 0.065)),
    maxIrisDown: Math.min(MAX_CALIBRATION_BOUNDS.maxIrisDown, Math.max(0.08, Number(b.maxIrisDown) || 0.115)),
    maxIrisCornerDown: Math.min(MAX_CALIBRATION_BOUNDS.maxIrisCornerDown, Math.max(0.025, Number(b.maxIrisCornerDown) || 0.040)),
    maxLookDown: Math.min(MAX_CALIBRATION_BOUNDS.maxLookDown, Math.max(0.28, Number(b.maxLookDown) || 0.38)),
    maxYawSide: Math.min(MAX_CALIBRATION_BOUNDS.maxYawSide, Math.max(0.065, Number(b.maxYawSide) || 0.09)),
    maxIrisSide: Math.min(MAX_CALIBRATION_BOUNDS.maxIrisSide, Math.max(0.08, Number(b.maxIrisSide) || 0.115)),
    maxLookSide: Math.min(MAX_CALIBRATION_BOUNDS.maxLookSide, Math.max(0.26, Number(b.maxLookSide) || 0.36)),
  };
}

export function getSavedBaseline() {
  try {
    const raw = localStorage.getItem(BASELINE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const yaw = Number(parsed?.yaw);
    const pitch = Number(parsed?.pitch);
    const irisX = Number(parsed?.irisX);
    const irisY = Number(parsed?.irisY);
    // Reject tampered/corrupt/off-axis localStorage center baselines
    if (
      !Number.isFinite(yaw) ||
      !Number.isFinite(pitch) ||
      !Number.isFinite(irisX) ||
      !Number.isFinite(irisY) ||
      Math.abs(yaw) > 0.14 ||
      pitch < 0.04 ||
      pitch > 0.32 ||
      irisX < 0.32 ||
      irisX > 0.68 ||
      irisY < 0.32 ||
      irisY > 0.68
    ) {
      localStorage.removeItem(BASELINE_KEY);
      return null;
    }
    const irisCornerY = Number.isFinite(Number(parsed?.irisCornerY)) ? Number(parsed.irisCornerY) : 0;
    const calibratedAt = Number(parsed?.calibratedAt) || 0;
    const calibV = Number(parsed?.calibV) || 1;
    return {
      yaw,
      pitch,
      irisX,
      irisY,
      irisCornerY,
      calibratedAt,
      calibV,
      bounds: sanitizeBounds(parsed.bounds),
      screenMeta: parsed.screenMeta || null,
    };
  } catch {
    return null;
  }
}

export function saveBaseline(baseline) {
  try {
    const clean = {
      yaw: Number(baseline.yaw) || 0,
      pitch: Number(baseline.pitch) || 0.16,
      irisX: Number(baseline.irisX) || 0.5,
      irisY: Number(baseline.irisY) || 0.5,
      irisCornerY: Number(baseline.irisCornerY) || 0,
      calibratedAt: Number(baseline.calibratedAt) || 0,
      calibV: Number(baseline.calibV) || 1,
      bounds: sanitizeBounds(baseline.bounds),
      screenMeta: baseline.screenMeta || {
        width: window.screen?.width || window.innerWidth,
        height: window.screen?.height || window.innerHeight,
        dpr: window.devicePixelRatio || 1,
      },
    };
    localStorage.setItem(BASELINE_KEY, JSON.stringify(clean));
  } catch {}
}

export async function sampleStableGazeMetrics(videoEl, frames = 6) {
  const allPts = [];
  for (let i = 0; i < frames + 4 && allPts.length < frames; i++) {
    const pt = await sampleVideoGazeMetrics(videoEl).catch(() => null);
    if (pt) allPts.push(pt);
    if (allPts.length < frames) await new Promise((r) => setTimeout(r, 45));
  }
  if (!allPts.length) return null;
  // Prefer open-eye frames, but fall back cleanly if glasses/squint raise blink score
  const clean = allPts.filter((p) => (p.blink ?? 0) < 0.38);
  const samples = clean.length ? clean : allPts;
  const med = (key) => {
    const arr = samples.map((s) => s[key]).sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)];
  };
  return {
    yaw: med("yaw"),
    pitch: med("pitch"),
    irisX: med("irisX"),
    irisY: med("irisY"),
    irisCornerY: med("irisCornerY"),
    lookDown: med("lookDown"),
    lookSide: med("lookSide"),
  };
}

let lastDetectTs = 0;
function nextDetectTs() {
  const nowMs = Math.round(performance.now());
  lastDetectTs = nowMs > lastDetectTs ? nowMs : lastDetectTs + 1;
  return lastDetectTs;
}

let lastObjDetectTs = 0;
function nextObjDetectTs() {
  const nowMs = Math.round(performance.now());
  lastObjDetectTs = nowMs > lastObjDetectTs ? nowMs : lastObjDetectTs + 1;
  return lastObjDetectTs;
}

export async function sampleVideoGazeMetrics(videoEl) {
  if (!videoEl || videoEl.readyState < 2) return null;
  const { faceLandmarker } = await loadModels();
  const res = faceLandmarker.detectForVideo(videoEl, nextDetectTs());
  const face = res?.faceLandmarks?.[0];
  if (!face) return null;
  const m = eyeIrisMetrics(face);
  if (!m) return null;
  const bg = blendshapeGaze(res?.faceBlendshapes);
  return {
    yaw: m.yaw,
    pitch: m.pitch,
    irisX: m.irisX,
    irisY: m.irisY,
    irisCornerY: m.irisCornerY,
    lookDown: bg ? bg.lookDown : 0,
    lookSide: bg ? Math.max(bg.lookLeft, bg.lookRight) : 0,
    blink: bg ? bg.blink : 0,
  };
}

let visionPromise = null;
async function resolveModelAsset(localUrl, cdnUrl) {
  try {
    const r = await fetch(localUrl, { method: "HEAD" });
    const ct = (r.headers.get("content-type") || "").toLowerCase();
    if (r.ok && !ct.includes("text/html")) return localUrl;
  } catch {}
  return cdnUrl;
}

async function loadModels() {
  if (!visionPromise) {
    visionPromise = (async () => {
      let fileset;
      try {
        fileset = await FilesetResolver.forVisionTasks(LOCAL_WASM_URL);
      } catch {
        fileset = await FilesetResolver.forVisionTasks(CDN_WASM_URL);
      }

      const [faceModelUrl, objectModelUrl] = await Promise.all([
        resolveModelAsset(LOCAL_FACE_MODEL_URL, CDN_FACE_MODEL_URL),
        resolveModelAsset(LOCAL_OBJECT_MODEL_URL, CDN_OBJECT_MODEL_URL),
      ]);

      const baseOpts = (delegate, url) => ({
        baseOptions: { modelAssetPath: url, delegate },
        runningMode: "VIDEO",
        numFaces: 4,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.35,
        minFacePresenceConfidence: 0.35,
        minTrackingConfidence: 0.4,
      });

      let faceLandmarker;
      try {
        faceLandmarker = await FaceLandmarker.createFromOptions(fileset, baseOpts("GPU", faceModelUrl));
      } catch {
        try {
          faceLandmarker = await FaceLandmarker.createFromOptions(fileset, baseOpts("CPU", faceModelUrl));
        } catch {
          faceLandmarker = await FaceLandmarker.createFromOptions(fileset, baseOpts("CPU", CDN_FACE_MODEL_URL));
        }
      }

      let objectDetector = null;
      try {
        objectDetector = await ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: objectModelUrl, delegate: "CPU" },
          runningMode: "VIDEO",
          scoreThreshold: 0.2,
          categoryAllowlist: ["cell phone", "laptop", "book"],
          maxResults: 5,
        });
      } catch {
        try {
          objectDetector = await ObjectDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: CDN_OBJECT_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            scoreThreshold: 0.2,
            categoryAllowlist: ["cell phone", "laptop", "book"],
            maxResults: 5,
          });
        } catch {}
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

  const rIris = avgPts(landmarks, [469, 470, 471, 472]) || landmarks[468];
  const lIris = avgPts(landmarks, [474, 475, 476, 477]) || landmarks[473];
  const rTop = landmarks[159];
  const rBot = landmarks[145];
  const lTop = landmarks[386];
  const lBot = landmarks[374];

  let irisX = 0.5;
  let irisY = 0.5;
  let irisCornerY = 0;
  if (rIris && lIris && rTop && rBot && lTop && lBot) {
    const rW = Math.max(0.005, rInner.x - rOuter.x);
    const lW = Math.max(0.005, lOuter.x - lInner.x);
    const rX = (rIris.x - rOuter.x) / rW;
    const lX = (lIris.x - lInner.x) / lW;

    const rH = Math.max(0.003, rBot.y - rTop.y);
    const lH = Math.max(0.003, lBot.y - lTop.y);
    const rY = (rIris.y - rTop.y) / rH;
    const lY = (lIris.y - lTop.y) / lH;

    // Stationary orbital-corner vertical ratio avoids drooping-eyelid distortion on downward looks
    const rCornerY = (rOuter.y + rInner.y) / 2;
    const lCornerY = (lInner.y + lOuter.y) / 2;
    irisCornerY = (((rIris.y - rCornerY) / rW) + ((lIris.y - lCornerY) / lW)) / 2;

    irisX = (rX + lX) / 2;
    irisY = (rY + lY) / 2;
  }

  const lipTop = landmarks[13];
  const lipBot = landmarks[14];
  const lipLeft = landmarks[61];
  const lipRight = landmarks[291];
  const mouthW = lipLeft && lipRight ? Math.max(0.02, Math.abs(lipRight.x - lipLeft.x)) : faceW * 0.4;
  const lipGap = lipTop && lipBot ? Math.abs(lipBot.y - lipTop.y) / faceH : 0;
  const mar = lipTop && lipBot ? Math.abs(lipBot.y - lipTop.y) / mouthW : 0;

  return { yaw, pitch, irisX, irisY, irisCornerY, lipGap, mar, rIris, lIris };
}

const OUTER_LIP_RING = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const INNER_LIP_RING = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];

function strokeRing(ctx, lm, indices, w, h) {
  let started = false;
  ctx.beginPath();
  for (const idx of indices) {
    const p = lm[idx];
    if (!p) continue;
    if (!started) {
      ctx.moveTo(p.x * w, p.y * h);
      started = true;
    } else {
      ctx.lineTo(p.x * w, p.y * h);
    }
  }
  if (started) {
    ctx.closePath();
    ctx.stroke();
  }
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
    jawOpen: map.jawOpen || 0,
    blink,
    eyeOpen: Math.max(0, 1 - blink),
  };
}

// Fast lightweight overlay (face box, iris circles, and live outer/inner lip-sync contour)
function drawFastOverlay(ctx, w, h, faces, lipSyncStatus = "Synced") {
  ctx.clearRect(0, 0, w, h);
  const lipMismatch = lipSyncStatus === "Mismatch";
  const lipSpeaking = lipSyncStatus === "Speaking (Synced)";
  for (const lm of faces) {
    const top = lm[10];
    const bot = lm[152];
    const left = lm[234];
    const right = lm[454];
    if (top && bot && left && right) {
      ctx.strokeStyle = "rgba(91, 140, 255, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        left.x * w,
        top.y * h,
        (right.x - left.x) * w,
        (bot.y - top.y) * h
      );
    }
    const rIris = avgPts(lm, [469, 470, 471, 472]) || lm[468];
    const lIris = avgPts(lm, [474, 475, 476, 477]) || lm[473];
    ctx.strokeStyle = "#5be3a0";
    ctx.lineWidth = 1.8;
    for (const p of [rIris, lIris]) {
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = lipMismatch
      ? "rgba(245, 158, 11, 0.92)"
      : lipSpeaking
      ? "rgba(56, 189, 248, 0.88)"
      : "rgba(91, 227, 160, 0.72)";
    ctx.lineWidth = lipMismatch ? 1.7 : 1.2;
    strokeRing(ctx, lm, OUTER_LIP_RING, w, h);
    strokeRing(ctx, lm, INNER_LIP_RING, w, h);
  }
}

export function captureCompressedSnapshot(videoEl, maxW = 320, quality = 0.48) {
  try {
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return "";
    const w = Math.min(maxW, videoEl.videoWidth);
    const h = Math.max(1, Math.round((videoEl.videoHeight / videoEl.videoWidth) * w));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(videoEl, 0, 0, w, h);
    return c.toDataURL("image/jpeg", quality);
  } catch {
    return "";
  }
}

async function evaluateFaceGuideBox(videoEl) {
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
    return { ready: false, error: "Camera is still warming up..." };
  }
  const probe = document.createElement("canvas");
  probe.width = 32;
  probe.height = 24;
  const pCtx = probe.getContext("2d", { willReadFrequently: true });
  if (pCtx) {
    pCtx.drawImage(videoEl, 0, 0, 32, 24);
    const d = pCtx.getImageData(0, 0, 32, 24).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) {
      sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    }
    if (sum / (d.length / 4) < 22) {
      return { ready: false, error: "Camera view is too dark — improve lighting." };
    }
  }

  const { faceLandmarker } = await loadModels();
  const res = faceLandmarker.detectForVideo(videoEl, nextDetectTs());
  const faces = res?.faceLandmarks || [];
  if (faces.length === 0) {
    return { ready: false, error: "Put your head inside the box to unlock capture." };
  }
  if (faces.length > 1) {
    return { ready: false, error: "Multiple faces detected — only you may appear." };
  }
  const lm = faces[0];
  const left = lm[234]?.x;
  const right = lm[454]?.x;
  const top = lm[10]?.y;
  const bot = lm[152]?.y;
  const nose = lm[1];
  const rOuter = lm[33];
  const lOuter = lm[263];
  if (left == null || right == null || top == null || bot == null) {
    return { ready: false, error: "Keep your full face inside the guide box." };
  }

  const minX = Math.min(left, right);
  const maxX = Math.max(left, right);
  const minY = Math.min(top, bot);
  const maxY = Math.max(top, bot);
  const fw = maxX - minX;
  const fh = maxY - minY;

  if (fw < 0.14 || fh < 0.20) {
    return { ready: false, error: "Move closer so your face fills the guide box." };
  }
  if (fw > 0.50 || fh > 0.72) {
    return { ready: false, error: "Move back slightly so your full head fits in the box." };
  }
  // Guide box spans x: 0.28..0.72, y: 0.16..0.78 (allow small 3% cheek/chin tolerance inside box)
  if (minX < 0.25 || maxX > 0.75 || minY < 0.13 || maxY > 0.81) {
    return { ready: false, error: "Head outside box — center your whole face inside the dashed frame." };
  }
  if (nose && rOuter && lOuter) {
    const yaw = Math.abs((nose.x - (rOuter.x + lOuter.x) / 2) / Math.max(0.04, Math.abs(lOuter.x - rOuter.x)));
    if (yaw > 0.11) {
      return { ready: false, error: "Look straight ahead into the camera." };
    }
  }
  return { ready: true, error: "Face aligned inside box — ready to capture." };
}

export async function checkFaceInGuideBox(videoEl) {
  try {
    return await evaluateFaceGuideBox(videoEl);
  } catch {
    return { ready: false, error: "Checking face alignment..." };
  }
}

export async function captureCenteredFaceSnapshot(videoEl) {
  try {
    const check = await evaluateFaceGuideBox(videoEl);
    if (!check.ready) {
      return { ok: false, error: check.error };
    }
    const image = captureCompressedSnapshot(videoEl, 320, 0.55);
    if (!image) {
      return { ok: false, error: "Could not capture photo — please retry." };
    }
    return { ok: true, image };
  } catch {
    return { ok: false, error: "Could not verify face alignment — center your face and retry." };
  }
}

export async function startProctoring({
  videoEl,
  canvasEl,
  forceCalibrate = false,
  getAudioTelemetry,
  canCheckFocus,
  onStatus,
  onGaze,
  onLipSync,
  onBaseline,
  onFeatures,
  onWarning,
  onEvent,
  signal,
}) {
  let stopped = Boolean(signal?.aborted);
  let stream = null;
  let rafId = null;
  let blurTimer = null;
  let settleTimer = null;
  let onVisChange = null;
  let onBlur = null;
  let onFocus = null;
  let onResize = null;
  let extCheckTimer = null;
  let lastVideoTime = -1;
  let lastFrameAt = 0;
  let lastPhoneCheck = 0;
  let lastGazeText = "";
  let lastLipText = "";

  let activeAway = null;
  const stopNow = () => {
    stopped = true;
    clearTimeout(blurTimer);
    clearTimeout(settleTimer);
    clearTimeout(activeAway?.fallbackTimer);
    activeAway = null;
    clearInterval(extCheckTimer);
    cancelAnimationFrame(rafId);
    if (onVisChange) document.removeEventListener("visibilitychange", onVisChange);
    if (onBlur) window.removeEventListener("blur", onBlur);
    if (onFocus) window.removeEventListener("focus", onFocus);
    if (onResize) window.removeEventListener("resize", onResize);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  signal?.addEventListener("abort", stopNow, { once: true });

  const saved = forceCalibrate ? null : getSavedBaseline();
  let calibrated = Boolean(saved);
  const calibSamples = [];
  let baseline = saved || { yaw: 0, pitch: 0.16, irisX: 0.5, irisY: 0.5 };
  const model = getActiveGazeModel();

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
  let lastExtEmit = 0;
  let lastResizeEmit = 0;
  let irisHistory = [];
  let prevLuma = null;
  let staticStartTs = null;
  let lastStaticEmit = 0;
  let secondaryObjStreak = 0;
  let phoneStreak = 0;
  let audioNoiseFloor = 10;
  let audioWindow = [];
  let prevAiState = "";
  let processingEnteredAt = 0;
  let audioGraceUntil = 0;
  let lastAudioEmit = 0;
  let prevMar = 0;
  let prevJaw = 0;
  let lipAlertUntil = 0;
  let darkStartTs = null;
  let lastDarkEmit = 0;
  const motionCanvas = document.createElement("canvas");
  motionCanvas.width = 32;
  motionCanvas.height = 24;
  const motionCtx = motionCanvas.getContext("2d", { willReadFrequently: true });

  const emitGaze = (txt) => {
    if (txt !== lastGazeText) {
      lastGazeText = txt;
      onGaze?.(txt);
    }
  };
  const emitLipSync = (txt) => {
    if (txt !== lastLipText) {
      lastLipText = txt;
      onLipSync?.(txt);
    }
  };
  const emitWarning = (msg) => onWarning?.(msg);

  let readyForBlur = false;
  const focusAllowed = () =>
    !stopped && readyForBlur && (typeof canCheckFocus !== "function" || Boolean(canCheckFocus()));

  const fmtTime = (ms) => {
    try {
      return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch {
      return new Date(ms).toISOString();
    }
  };
  const fmtDur = (sec) => (sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${sec % 60}s`);

  function commitAway(stillAway = false) {
    if (!activeAway) return;
    clearTimeout(activeAway.fallbackTimer);
    const nowMs = Date.now();
    const durationSec = Math.max(1, Math.round((nowMs - activeAway.leftMs) / 1000));
    const detail = stillAway
      ? `${activeAway.reason} — away ${fmtDur(durationSec)} (left ${activeAway.leftAtStr}, still away)`
      : `${activeAway.reason} — away ${fmtDur(durationSec)} (left ${activeAway.leftAtStr}, returned ${fmtTime(nowMs)})`;
    activeAway = null;
    if (nowMs - lastTabEmit < 1200) return;
    lastTabEmit = nowMs;
    emitWarning(`Tab switch recorded (${fmtDur(durationSec)} away).`);
    onEvent?.({
      type: "tab_switch",
      at: new Date(nowMs).toISOString(),
      durationSec,
      confidence: 1,
      detail,
    });
  }

  function beginAway(reason) {
    if (!focusAllowed() || activeAway) return;
    const leftMs = Date.now();
    activeAway = {
      leftMs,
      leftAtStr: fmtTime(leftMs),
      reason,
      fallbackTimer: setTimeout(() => commitAway(true), 20000),
    };
    emitWarning("Window/tab switch detected — return immediately.");
  }

  onResize = () => {
    if (!focusAllowed()) return;
    const availW = window.screen?.availWidth || window.innerWidth;
    const availH = window.screen?.availHeight || window.innerHeight;
    if (window.innerWidth < availW * 0.72 || window.innerHeight < availH * 0.72) {
      const now = Date.now();
      if (now - lastResizeEmit >= 6000) {
        lastResizeEmit = now;
        emitWarning("Split-screen or resized window detected during interview.");
        onEvent?.({
          type: "window_resize",
          at: new Date().toISOString(),
          durationSec: 0,
          confidence: 0.9,
          detail: `Window shrunk to ${window.innerWidth}x${window.innerHeight}`,
        });
      }
    }
  };
  onVisChange = () => {
    if (document.hidden) {
      beginAway("Switched tab or minimized");
    } else if (!document.hidden && document.hasFocus()) {
      clearTimeout(blurTimer);
      commitAway(false);
    }
  };
  onBlur = () => {
    if (!focusAllowed() || activeAway) return;
    clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      if (focusAllowed() && !document.hasFocus()) {
        beginAway("Window lost focus");
      }
    }, 550);
  };
  onFocus = () => {
    clearTimeout(blurTimer);
    if (activeAway && !document.hidden && document.hasFocus()) {
      commitAway(false);
    }
  };
  document.addEventListener("visibilitychange", onVisChange);
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onFocus);
  window.addEventListener("resize", onResize);

  const checkExtendedScreen = () => {
    if (stopped || !readyForBlur) return;
    try {
      if (window.screen?.isExtended) {
        const now = Date.now();
        if (now - lastExtEmit >= 60000) {
          lastExtEmit = now;
          emitWarning("Secondary display detected — keep attention strictly on the main screen.");
          onEvent?.({
            type: "extended_monitor",
            at: new Date().toISOString(),
            durationSec: 0,
            confidence: 0.95,
            detail: "Extended / secondary monitor connected",
          });
        }
      }
    } catch {}
  };
  extCheckTimer = setInterval(checkExtendedScreen, 5000);

  try {
    onStatus?.({ state: "loading", text: "Starting camera...", calibrated: false });
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }
    const vTrack = stream.getVideoTracks()[0];
    if (vTrack) {
      if (VIRTUAL_CAM_RE.test(vTrack.label || "")) {
        emitWarning(`Virtual camera software detected (${vTrack.label}).`);
        onEvent?.({
          type: "virtual_camera",
          at: new Date().toISOString(),
          durationSec: 0,
          confidence: 0.95,
          detail: `Virtual camera device: ${vTrack.label}`.slice(0, 150),
        });
      }
      vTrack.addEventListener("ended", () => {
        if (stopped) return;
        onStatus?.({ state: "lost", text: "Camera disconnected", calibrated: false });
        onEvent?.({
          type: "camera_lost",
          at: new Date().toISOString(),
          durationSec: 0,
          confidence: 1,
          detail: "Webcam stream disconnected during interview",
        });
      });
    }
    videoEl.srcObject = stream;
    await videoEl.play().catch(() => {});

    // Give browser fullscreen / permission transition 2.5s to settle before counting blur/tab switches
    settleTimer = setTimeout(() => {
      if (!stopped) {
        readyForBlur = true;
        checkExtendedScreen();
      }
    }, 2500);

    let faceLandmarker = null;
    let objectDetector = null;
    try {
      const loaded = await loadModels();
      faceLandmarker = loaded.faceLandmarker;
      objectDetector = loaded.objectDetector;
    } catch {
      // Camera IS working — degrade cleanly to photo-only proctoring rather than falsely claiming "Camera unavailable"
      onStatus?.({
        state: "active",
        text: "Camera active (photo integrity mode)",
        calibrated: false,
      });
      emitWarning("AI vision models blocked on this network — periodic photo proctoring remains active.");
      return () => {
        stopNow();
        signal?.removeEventListener("abort", stopNow);
      };
    }
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }

    onStatus?.({
      state: calibrated ? "active" : "calibrating",
      text: calibrated
        ? "Integrity monitor active"
        : "Calibrating gaze...",
      calibrated,
    });
    const ctx = canvasEl.getContext("2d");

    const loop = (now) => {
      if (stopped) return;
      rafId = requestAnimationFrame(loop);

      // 220ms (~4.5 FPS) keeps CPU smooth while still catching 450ms glances
      if (now - lastFrameAt < 220 || videoEl.readyState < 2) return;
      lastFrameAt = now;
      if (videoEl.currentTime === lastVideoTime) return;
      lastVideoTime = videoEl.currentTime;

      const vw = videoEl.videoWidth || 480;
      const vh = videoEl.videoHeight || 360;
      if (canvasEl.width !== vw || canvasEl.height !== vh) {
        canvasEl.width = vw;
        canvasEl.height = vh;
      }

      let result;
      try {
        result = faceLandmarker.detectForVideo(videoEl, nextDetectTs());
      } catch {
        return;
      }

      const faces = result?.faceLandmarks || [];
      const ts = Date.now();
      const lipOverlayState = ts < lipAlertUntil ? "Mismatch" : lastLipText || "Synced";
      drawFastOverlay(ctx, canvasEl.width, canvasEl.height, faces, lipOverlayState);

      const runObjectDetection = () => {
        if (!objectDetector || ts - lastPhoneCheck < 800) return;
        lastPhoneCheck = ts;
        try {
          const obj = objectDetector.detectForVideo(videoEl, nextObjDetectTs());
          let strongPhone = null;
          let weakPhone = null;
          let secondaryHit = null;
          for (const d of obj?.detections || []) {
            for (const c of d.categories || []) {
              const name = c.categoryName;
              const score = c.score || 0;
              if (name === "cell phone") {
                if (score >= 0.25 && (!strongPhone || score > strongPhone.score)) {
                  strongPhone = { label: "Mobile phone", score };
                } else if (score >= 0.20 && (!weakPhone || score > weakPhone.score)) {
                  weakPhone = { label: "Mobile phone", score };
                }
              }
              if ((name === "laptop" || name === "book") && score >= 0.50) {
                secondaryHit = {
                  label: name === "laptop" ? "Secondary laptop/tablet" : "Book or written notes",
                  score,
                };
              }
            }
          }
          phoneStreak = weakPhone || strongPhone ? phoneStreak + 1 : 0;
          secondaryObjStreak = secondaryHit ? secondaryObjStreak + 1 : 0;
          const phoneHit = strongPhone || (phoneStreak >= 2 ? weakPhone : null);
          const finalHit = phoneHit || (secondaryObjStreak >= 2 ? secondaryHit : null);
          if (finalHit && ts - lastPhoneEmit >= 4000) {
            lastPhoneEmit = ts;
            emitWarning(`${finalHit.label} detected in camera view.`);
            onEvent?.({
              type: "phone_detected",
              at: new Date().toISOString(),
              durationSec: 0,
              confidence: Number(finalHit.score.toFixed(2)),
              detail: `${finalHit.label} detected (${Math.round(finalHit.score * 100)}% conf)`,
            });
          }
        } catch {}
      };

      const checkAudioAnomaly = (jawOpenVal, marVal, aud = null) => {
        const lipVel = Math.abs(marVal - prevMar) + Math.abs(jawOpenVal - prevJaw);
        prevMar = marVal;
        prevJaw = jawOpenVal;

        const lipsMoving = marVal >= 0.085 || jawOpenVal >= 0.075 || lipVel >= 0.035;
        if (!aud || !Number.isFinite(aud.speechBand)) {
          if (ts >= lipAlertUntil) emitLipSync(lipsMoving ? "Speaking (Synced)" : "Synced");
          return;
        }
        if (aud.aiState !== prevAiState) {
          if (prevAiState === "listening") {
            // Candidate just paused to auto-submit or clicked Done speaking — allow generous trailing settle time
            audioGraceUntil = ts + 2600;
          } else if (prevAiState === "speaking") {
            audioGraceUntil = ts + 850;
          }
          if (aud.aiState === "processing") {
            processingEnteredAt = ts;
          }
          prevAiState = aud.aiState;
        }
        if (ts < audioGraceUntil) {
          audioWindow = [];
          return;
        }
        if (aud.speechBand < 24 && aud.aiState !== "speaking") {
          audioNoiseFloor = audioNoiseFloor * 0.9 + aud.speechBand * 0.1;
        }
        const voiceActive = aud.speechBand >= Math.max(25, audioNoiseFloor + 14);
        const loudMin = aud.finishingPause ? Math.max(46, audioNoiseFloor + 26) : Math.max(38, audioNoiseFloor + 20);
        const loudSpeech = aud.speechBand >= loudMin;
        audioWindow.push({ ts, voiceActive, loudSpeech, lipsMoving, mar: marVal, lipVel, jaw: jawOpenVal });
        audioWindow = audioWindow.filter((s) => ts - s.ts <= 1600);

        const triggerLipAlert = (msg, confidence) => {
          lastAudioEmit = ts;
          lipAlertUntil = ts + 3200;
          audioWindow = [];
          emitLipSync("Mismatch");
          emitWarning(msg);
          onEvent?.({
            type: "audio_anomaly",
            at: new Date().toISOString(),
            durationSec: 1,
            confidence,
            detail: msg,
          });
        };

        if (ts >= lipAlertUntil) {
          if (aud.aiState === "listening" && voiceActive && lipsMoving) {
            emitLipSync("Speaking (Synced)");
          } else {
            emitLipSync("Synced");
          }
        }
        if (ts - lastAudioEmit < 7000) return;

        // 1. Speech while AI is speaking -> check candidate visual lip oscillation (speaker-bleed safe)
        if (aud.aiState === "speaking") {
          const speakWin = audioWindow.filter((s) => ts - s.ts <= 1400);
          if (
            speakWin.length >= 6 &&
            speakWin.filter((s) => s.lipsMoving).length >= 5 &&
            speakWin.filter((s) => s.lipVel >= 0.035).length >= 3
          ) {
            triggerLipAlert("Lip movement detected while AI question was speaking — stay silent until prompt ends.", 0.85);
          }
          return;
        }

        // 2. Audio without Lip Sync: genuinely loud external speech while candidate lips are still
        const recent1s = audioWindow.filter((s) => ts - s.ts <= 1050);
        const maxRecentVel = recent1s.reduce((mx, s) => Math.max(mx, s.lipVel), 0);
        if (
          recent1s.length >= 5 &&
          recent1s.every((s) => s.loudSpeech) &&
          recent1s.every((s) => !s.lipsMoving) &&
          maxRecentVel < 0.03
        ) {
          triggerLipAlert("Audio without lip sync — possible external voice or second person speaking.", 0.9);
          return;
        }

        // 3. Silent Lip Movement without Voice: whispering/mouthing to a helper off-mic
        const silentWin = audioWindow.filter((s) => ts - s.ts <= 1400);
        if (
          silentWin.length >= 5 &&
          silentWin.every((s) => !s.voiceActive) &&
          silentWin.filter((s) => s.lipsMoving).length >= 4 &&
          silentWin.filter((s) => s.lipVel >= 0.035).length >= 2
        ) {
          triggerLipAlert("Lip movement without voice audio — possible silent whispering or off-mic communication.", 0.86);
          return;
        }

        // 4. Out-of-Sync Active Answer: loud speech bursts while lips remain flat/frozen (skip silence finish countdowns)
        if (aud.aiState === "listening" && !aud.finishingPause) {
          const syncWin = audioWindow.filter((s) => ts - s.ts <= 1550);
          const maxVel = syncWin.reduce((mx, s) => Math.max(mx, s.lipVel), 0);
          const maxMar = syncWin.reduce((mx, s) => Math.max(mx, s.mar), 0);
          if (
            syncWin.length >= 6 &&
            syncWin.filter((s) => s.loudSpeech).length >= 6 &&
            maxVel < 0.025 &&
            maxMar < 0.07
          ) {
            triggerLipAlert("Lip-sync mismatch — speech detected without matching candidate lip motion.", 0.88);
            return;
          }
        }

        // 5. Off-turn conversation while interview is genuinely idle (avoid flagging trailing answer pauses during upload/scoring)
        if (
          (aud.aiState === "idle" || (aud.aiState === "processing" && ts - processingEnteredAt >= 3500)) &&
          audioWindow.length >= 6 &&
          audioWindow.filter((s) => s.loudSpeech).length >= 5 &&
          audioWindow.filter((s) => s.lipsMoving).length >= 4
        ) {
          triggerLipAlert("Off-turn conversation detected while interview was not listening for an answer.", 0.85);
        }
      };

      // Always run phone/object detection before face-count/blink early returns so close phones covering the face still trigger
      runObjectDetection();

      // Static-frame / photo-spoof check (~every 1s)
      if (motionCtx && ts - (prevLuma?.ts || 0) >= 1000) {
        try {
          motionCtx.drawImage(videoEl, 0, 0, 32, 24);
          const d = motionCtx.getImageData(0, 0, 32, 24).data;
          const samples = [];
          let diffSum = 0;
          let lumaSum = 0;
          for (let i = 0; i < d.length; i += 32) {
            const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
            samples.push(lum);
            lumaSum += lum;
          }
          const avgLuma = samples.length ? lumaSum / samples.length : 128;
          if (avgLuma < 14) {
            if (!darkStartTs) darkStartTs = ts;
            if (ts - darkStartTs >= 3000 && ts - lastDarkEmit >= 6000) {
              lastDarkEmit = ts;
              emitWarning("Camera view obstructed or too dark — uncover lens and ensure lighting.");
              onEvent?.({
                type: "no_face",
                at: new Date().toISOString(),
                durationSec: Math.round((ts - darkStartTs) / 1000),
                confidence: 0.92,
                detail: "Camera lens covered or pitch dark frame",
              });
            }
          } else {
            darkStartTs = null;
          }
          if (prevLuma?.samples?.length === samples.length) {
            for (let i = 0; i < samples.length; i++) {
              diffSum += Math.abs(samples[i] - prevLuma.samples[i]);
            }
            const meanDiff = diffSum / samples.length;
            if (meanDiff < 0.65) {
              if (!staticStartTs) staticStartTs = ts;
              if (ts - staticStartTs >= 10000 && ts - lastStaticEmit >= 15000) {
                lastStaticEmit = ts;
                emitWarning("No natural video movement detected — ensure live webcam feed is active.");
                onEvent?.({
                  type: "static_feed",
                  at: new Date().toISOString(),
                  durationSec: Math.round((ts - staticStartTs) / 1000),
                  confidence: 0.85,
                  detail: "Static / frozen webcam feed (possible photo or looped feed spoof)",
                });
              }
            } else {
              staticStartTs = null;
            }
          }
          prevLuma = { ts, samples };
        } catch {}
      }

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
        if (ts - multiStart >= 450 && ts - lastMultiEmit >= 4000) {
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
      const audCtx = typeof getAudioTelemetry === "function" ? getAudioTelemetry() : null;
      checkAudioAnomaly(bg?.jawOpen || 0, m?.mar || 0, audCtx);

      // Ignore true full blinks (>= 0.58) without blocking downward gaze eyelid droop (0.32..0.55)
      if (bg && bg.blink >= 0.58) {
        emitGaze("Centered");
        return;
      }

      if (m && !calibrated) {
        calibSamples.push(m);
        if (calibSamples.length >= 10) {
          const prior = getSavedBaseline();
          baseline = {
            yaw: calibSamples.reduce((s, x) => s + x.yaw, 0) / calibSamples.length,
            pitch: calibSamples.reduce((s, x) => s + x.pitch, 0) / calibSamples.length,
            irisX: calibSamples.reduce((s, x) => s + x.irisX, 0) / calibSamples.length,
            irisY: calibSamples.reduce((s, x) => s + x.irisY, 0) / calibSamples.length,
            irisCornerY: calibSamples.reduce((s, x) => s + (x.irisCornerY || 0), 0) / calibSamples.length,
            calibratedAt: prior?.calibratedAt || 0,
            calibV: prior?.calibV || 1,
            bounds: prior?.bounds,
            screenMeta: prior?.screenMeta,
          };
          calibrated = true;
          saveBaseline(baseline);
          onBaseline?.(baseline);
          onStatus?.({
            state: "active",
            text: "Integrity monitor active",
            calibrated: true,
          });
        }
      } else if (m && calibrated) {
        const feats = extractGazeFeatures(m, baseline, bg);
        const pred = predictGaze(feats, model);
        onFeatures?.(feats, pred);

        const yawAbs = feats[0];
        const pitchDown = feats[1];
        const pitchUp = feats[2];
        const irisSide = feats[3];
        const irisDown = feats[4];
        const irisUp = feats[5];
        const lookSide = feats[6];
        const lookDown = feats[7];
        const lookUp = feats[8];
        const baseCornerY = Number.isFinite(baseline?.irisCornerY) ? baseline.irisCornerY : (m.irisCornerY || 0);
        const irisCornerDown = Math.max(0, (m.irisCornerY || 0) - baseCornerY);
        const b = sanitizeBounds(baseline?.bounds);

        const writingCode = Boolean(audCtx?.scratchpadActive);
        // Bottom-docked code scratchpad sits at the lower laptop edge — give a targeted viewport buffer only while open
        const downSafePitch = (b?.userCalibrated ? Math.max(0.072, b.maxPitchDown + 0.025) : 0.082) + (writingCode ? 0.028 : 0);
        const downSafeIris = (b?.userCalibrated ? Math.max(0.115, b.maxIrisDown + 0.025) : 0.135) + (writingCode ? 0.025 : 0);
        const downSafeCorner = (b?.userCalibrated ? Math.max(0.042, b.maxIrisCornerDown + 0.015) : 0.052) + (writingCode ? 0.015 : 0);
        const downSafeLook = (b?.userCalibrated ? Math.max(0.40, b.maxLookDown + 0.07) : 0.45) + (writingCode ? 0.10 : 0);
        const downLapProbCap = writingCode ? 0.82 : 0.74;

        const sideSafeYaw = b?.userCalibrated ? Math.max(0.075, b.maxYawSide + 0.018) : 0.085;
        const sideSafeIris = b?.userCalibrated ? Math.max(0.095, b.maxIrisSide + 0.022) : 0.11;
        const sideSafeLook = b?.userCalibrated ? Math.max(0.30, b.maxLookSide + 0.04) : 0.35;

        const insideDownZone =
          pitchDown <= downSafePitch &&
          irisDown <= downSafeIris &&
          irisCornerDown <= downSafeCorner &&
          lookDown <= downSafeLook &&
          pred.probs.looking_down_lap < downLapProbCap;

        const insideSideZone =
          yawAbs <= sideSafeYaw &&
          irisSide <= sideSafeIris &&
          lookSide <= sideSafeLook &&
          pred.probs.off_screen_side < 0.72;

        const targetProbs = {
          on_screen: insideDownZone && insideSideZone ? 1 : pred.probs.on_screen,
          off_screen_side: insideSideZone ? 0 : pred.probs.off_screen_side,
          looking_down_lap: insideDownZone ? 0 : pred.probs.looking_down_lap,
        };

        const alpha = 0.46;
        ema = {
          on_screen: ema.on_screen * (1 - alpha) + targetProbs.on_screen * alpha,
          off_screen_side: ema.off_screen_side * (1 - alpha) + targetProbs.off_screen_side * alpha,
          looking_down_lap: ema.looking_down_lap * (1 - alpha) + targetProbs.looking_down_lap * alpha,
        };

        const multiDownAgree =
          (pitchDown > downSafePitch &&
            (irisCornerDown > downSafeCorner * 0.9 ||
              irisDown > downSafeIris * 0.9 ||
              lookDown > Math.max(0.42, downSafeLook * 0.9))) ||
          (irisCornerDown > downSafeCorner && lookDown > Math.max(0.40, downSafeLook * 0.85));

        const rawDown =
          !insideDownZone &&
          (lookDown > downSafeLook || multiDownAgree);

        const rawSide =
          !insideSideZone &&
          (yawAbs > sideSafeYaw ||
            lookSide > sideSafeLook ||
            (irisSide > sideSafeIris && lookSide > 0.24));

        // Only flag genuine above-camera gazes, never normal reading of the top Question header
        const rawUp = pitchUp > 0.10 || (irisUp > 0.20 && lookUp > 0.44);

        const isDown =
          !insideDownZone &&
          (rawDown || (ema.looking_down_lap >= downLapProbCap && lookDown > Math.max(0.40, downSafeLook * 0.88)));
        const isSide = !insideSideZone && (rawSide || rawUp || (ema.off_screen_side >= 0.65 && (irisSide > 0.085 || yawAbs > 0.068)));
        emitGaze(
          isDown
            ? `Looking down (${Math.round(Math.max(ema.looking_down_lap, lookDown) * 100)}%)`
            : rawUp
            ? "Looking up off-screen"
            : isSide
            ? `Off-screen (${Math.round(Math.max(ema.off_screen_side, lookSide) * 100)}%)`
            : "Centered"
        );

        if (isDown) {
          if (!downStartTs) downStartTs = ts;
          if (ts - downStartTs >= (writingCode ? 950 : 600) && ts - lastDownCounted >= 4000) {
            lastDownCounted = ts;
            downGlanceTimes = downGlanceTimes.filter((t) => ts - t <= 300000);
            downGlanceTimes.push(ts);
            if (downGlanceTimes.length >= 3 && ts - lastPatternEmit >= 10000) {
              lastPatternEmit = ts;
              emitWarning(
                `Repeated downward glances (${downGlanceTimes.length}x) — possible off-camera phone/notes.`
              );
              onEvent?.({
                type: "looking_away",
                at: new Date().toISOString(),
                durationSec: 1,
                confidence: Number(Math.max(0.75, ema.looking_down_lap).toFixed(2)),
                detail: `Repeated downward glances (${downGlanceTimes.length}x in 5m — possible lap/phone check)`,
              });
            }
          }
        } else {
          downStartTs = null;
        }

        if (isDown || isSide) {
          irisHistory.push({ ts, x: m.irisX });
          irisHistory = irisHistory.filter((p) => ts - p.ts <= 2500);
          let dirChanges = 0;
          let prevDir = 0;
          let minX = 1;
          let maxX = 0;
          for (let i = 1; i < irisHistory.length; i++) {
            const dx = irisHistory[i].x - irisHistory[i - 1].x;
            minX = Math.min(minX, irisHistory[i].x);
            maxX = Math.max(maxX, irisHistory[i].x);
            if (Math.abs(dx) > 0.012) {
              const dir = dx > 0 ? 1 : -1;
              if (prevDir && dir !== prevDir) dirChanges += 1;
              prevDir = dir;
            }
          }
          const sweepNote =
            dirChanges >= 3 && maxX - minX > 0.07 ? " · sweeping scan pattern" : "";

          if (!awayStartTs) awayStartTs = ts;
          const elapsed = ts - awayStartTs;
          const requiredMs = isDown && !isSide && writingCode ? 1450 : 850;
          if (elapsed >= requiredMs && ts - lastAwayEmit >= 4500) {
            lastAwayEmit = ts;
            const conf = isDown ? Math.max(0.7, ema.looking_down_lap) : Math.max(0.7, ema.off_screen_side);
            const detail = isDown
              ? `Looking down off-screen (${Math.round(conf * 100)}% conf)${sweepNote}`
              : rawUp
              ? `Looking up off-screen (${Math.round(conf * 100)}% conf)${sweepNote}`
              : `Looking off-screen (${Math.round(conf * 100)}% conf)${sweepNote}`;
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
          irisHistory = [];
        }
      }
    };

    rafId = requestAnimationFrame(loop);
  } catch {
    onStatus?.({
      state: "unavailable",
      text: "Camera unavailable",
      calibrated: false,
    });
    onEvent?.({
      type: "camera_lost",
      at: new Date().toISOString(),
      durationSec: 0,
      confidence: 1,
      detail: "Webcam permission denied or hardware unavailable",
    });
  }

  return () => {
    stopNow();
    signal?.removeEventListener("abort", stopNow);
  };
}
