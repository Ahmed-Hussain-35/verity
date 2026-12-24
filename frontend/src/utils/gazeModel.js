import defaultModel from "./gaze_model.json";

const STORAGE_KEY = "verity_custom_gaze_model";
const CLASSES = ["on_screen", "off_screen_side", "looking_down_lap"];
export const GAZE_FEATURES = defaultModel.features;

export function getActiveGazeModel() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.W1?.length && parsed?.W2?.length) return parsed;
    }
  } catch {}
  return defaultModel;
}

export function hasCustomGazeModel() {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function resetCustomGazeModel() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

export function extractGazeFeatures(m, baseline, bg) {
  const yawDelta = m.yaw - baseline.yaw;
  const pitchDelta = m.pitch - baseline.pitch;
  const irisDx = m.irisX - baseline.irisX;
  const irisDy = m.irisY - baseline.irisY;

  return [
    Math.abs(yawDelta),
    Math.max(0, pitchDelta),
    Math.max(0, -pitchDelta),
    Math.abs(irisDx),
    Math.max(0, irisDy),
    Math.max(0, -irisDy),
    bg ? Math.max(bg.lookLeft, bg.lookRight) : 0,
    bg ? bg.lookDown : 0,
    bg ? bg.lookUp : 0,
    bg ? bg.eyeOpen : 0.9,
  ];
}

const relu = (v) => (v > 0 ? v : 0);
function softmax(logits) {
  const m = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - m));
  const s = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / s);
}

export function predictGaze(features, model = getActiveGazeModel()) {
  const z1 = model.b1.map((b, h) => model.W1[h].reduce((s, w, i) => s + w * features[i], b));
  const a1 = z1.map(relu);
  const logits = model.b2.map((b, c) => model.W2[c].reduce((s, w, h) => s + w * a1[h], b));
  const p = softmax(logits);
  let best = 0;
  for (let i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
  return {
    label: CLASSES[best],
    confidence: p[best],
    probs: {
      on_screen: p[0],
      off_screen_side: p[1],
      looking_down_lap: p[2],
    },
  };
}

export function trainAndSaveCustomModel(samples) {
  // Clone default model and fine-tune on user's real webcam samples
  const model = JSON.parse(JSON.stringify(defaultModel));
  const rows = samples.filter((s) => Array.isArray(s.x) && CLASSES.includes(s.label));
  if (rows.length < 15) throw new Error("Collect at least 15 samples across classes first.");

  const lr = 0.03;
  const hidden = model.b1.length;
  const nIn = model.features.length;
  const nOut = CLASSES.length;

  for (let ep = 0; ep < 60; ep++) {
    for (const s of rows) {
      const y = CLASSES.indexOf(s.label);
      const x = s.x;
      const z1 = model.b1.map((b, h) => model.W1[h].reduce((acc, w, i) => acc + w * x[i], b));
      const a1 = z1.map(relu);
      const logits = model.b2.map((b, c) => model.W2[c].reduce((acc, w, h) => acc + w * a1[h], b));
      const probs = softmax(logits);

      const dLogits = probs.map((p, c) => p - (c === y ? 1 : 0));
      const dA1 = a1.map((_, h) => dLogits.reduce((acc, d, c) => acc + model.W2[c][h] * d, 0));
      const dZ1 = dA1.map((d, h) => (z1[h] > 0 ? d : 0));

      for (let c = 0; c < nOut; c++) {
        model.b2[c] -= lr * dLogits[c];
        for (let h = 0; h < hidden; h++) {
          model.W2[c][h] -= lr * (dLogits[c] * a1[h] + 1e-4 * model.W2[c][h]);
        }
      }
      for (let h = 0; h < hidden; h++) {
        model.b1[h] -= lr * dZ1[h];
        for (let i = 0; i < nIn; i++) {
          model.W1[h][i] -= lr * (dZ1[h] * x[i] + 1e-4 * model.W1[h][i]);
        }
      }
    }
  }

  let correct = 0;
  for (const s of rows) {
    if (predictGaze(s.x, model).label === s.label) correct += 1;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
  return { accuracy: correct / rows.length, count: rows.length };
}
