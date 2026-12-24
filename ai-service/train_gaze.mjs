import fs from "node:fs";
import path from "node:path";

const CLASSES = ["on_screen", "off_screen_side", "looking_down_lap"];
const FEATURES = [
  "abs_yaw",
  "pitch_down",
  "pitch_up",
  "abs_iris_x",
  "iris_down",
  "iris_up",
  "look_side",
  "look_down",
  "look_up",
  "eye_open",
];

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rng, mean, std) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return mean + std * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function generateDataset(nPerClass = 450, seed = 42) {
  const rng = mulberry32(seed);
  const rows = [];

  for (let i = 0; i < nPerClass; i++) {
    // 0: on_screen (reading questions across screen & typing box)
    rows.push({
      x: [
        Math.abs(gauss(rng, 0.03, 0.035)),
        clamp(gauss(rng, 0.02, 0.035), 0, 0.11),
        clamp(gauss(rng, 0.01, 0.02), 0, 0.08),
        clamp(Math.abs(gauss(rng, 0.03, 0.035)), 0, 0.11),
        clamp(gauss(rng, 0.02, 0.03), 0, 0.10),
        clamp(gauss(rng, 0.01, 0.02), 0, 0.08),
        clamp(gauss(rng, 0.10, 0.07), 0, 0.28),
        clamp(gauss(rng, 0.12, 0.07), 0, 0.30),
        clamp(gauss(rng, 0.08, 0.05), 0, 0.24),
        clamp(gauss(rng, 0.85, 0.10), 0.45, 1.0),
      ],
      y: 0,
    });

    // 1: off_screen_side (looking far left/right or up off-screen)
    const side = rng() > 0.2;
    rows.push({
      x: [
        clamp(gauss(rng, side ? 0.20 : 0.05, 0.06), 0.04, 0.50),
        clamp(gauss(rng, 0.01, 0.03), 0, 0.10),
        clamp(gauss(rng, side ? 0.02 : 0.15, 0.05), 0, 0.35),
        clamp(gauss(rng, side ? 0.16 : 0.04, 0.05), 0.04, 0.40),
        clamp(gauss(rng, 0.02, 0.03), 0, 0.10),
        clamp(gauss(rng, side ? 0.02 : 0.14, 0.04), 0, 0.35),
        clamp(gauss(rng, side ? 0.55 : 0.12, 0.14), 0.10, 0.98),
        clamp(gauss(rng, 0.10, 0.06), 0, 0.28),
        clamp(gauss(rng, side ? 0.10 : 0.52, 0.12), 0.05, 0.95),
        clamp(gauss(rng, 0.82, 0.12), 0.45, 1.0),
      ],
      y: 1,
    });

    // 2: looking_down_lap (phone on lap / desk notes below screen)
    rows.push({
      x: [
        clamp(Math.abs(gauss(rng, 0.04, 0.04)), 0, 0.18),
        clamp(gauss(rng, 0.16, 0.05), 0.08, 0.40),
        0,
        clamp(Math.abs(gauss(rng, 0.04, 0.04)), 0, 0.16),
        clamp(gauss(rng, 0.17, 0.05), 0.08, 0.42),
        0,
        clamp(gauss(rng, 0.12, 0.07), 0, 0.32),
        clamp(gauss(rng, 0.56, 0.14), 0.30, 0.98),
        0,
        clamp(gauss(rng, 0.75, 0.12), 0.40, 1.0),
      ],
      y: 2,
    });
  }

  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return rows;
}

const relu = (v) => (v > 0 ? v : 0);
function softmax(logits) {
  const m = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - m));
  const s = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / s);
}

function trainMLP(trainRows, hidden = 12, epochs = 140, lr = 0.04, seed = 7) {
  const rng = mulberry32(seed);
  const nIn = FEATURES.length;
  const nOut = CLASSES.length;

  const W1 = Array.from({ length: hidden }, () =>
    Array.from({ length: nIn }, () => gauss(rng, 0, 0.25))
  );
  const b1 = Array(hidden).fill(0);
  const W2 = Array.from({ length: nOut }, () =>
    Array.from({ length: hidden }, () => gauss(rng, 0, 0.25))
  );
  const b2 = Array(nOut).fill(0);

  for (let ep = 0; ep < epochs; ep++) {
    for (let i = trainRows.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [trainRows[i], trainRows[j]] = [trainRows[j], trainRows[i]];
    }
    for (const { x, y } of trainRows) {
      const z1 = b1.map((b, h) => W1[h].reduce((s, w, i) => s + w * x[i], b));
      const a1 = z1.map(relu);
      const logits = b2.map((b, c) => W2[c].reduce((s, w, h) => s + w * a1[h], b));
      const probs = softmax(logits);

      const dLogits = probs.map((p, c) => p - (c === y ? 1 : 0));
      const dA1 = a1.map((_, h) => dLogits.reduce((s, d, c) => s + W2[c][h] * d, 0));
      const dZ1 = dA1.map((d, h) => (z1[h] > 0 ? d : 0));

      for (let c = 0; c < nOut; c++) {
        b2[c] -= lr * dLogits[c];
        for (let h = 0; h < hidden; h++) {
          W2[c][h] -= lr * (dLogits[c] * a1[h] + 1e-4 * W2[c][h]);
        }
      }
      for (let h = 0; h < hidden; h++) {
        b1[h] -= lr * dZ1[h];
        for (let i = 0; i < nIn; i++) {
          W1[h][i] -= lr * (dZ1[h] * x[i] + 1e-4 * W1[h][i]);
        }
      }
    }
  }
  return { features: FEATURES, classes: CLASSES, W1, b1, W2, b2 };
}

function predict(model, x) {
  const z1 = model.b1.map((b, h) => model.W1[h].reduce((s, w, i) => s + w * x[i], b));
  const a1 = z1.map(relu);
  const logits = model.b2.map((b, c) => model.W2[c].reduce((s, w, h) => s + w * a1[h], b));
  const probs = softmax(logits);
  let best = 0;
  for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
  return { pred: best, probs };
}

const rows = generateDataset();
const split = Math.floor(rows.length * 0.8);
const trainRows = rows.slice(0, split);
const testRows = rows.slice(split);

const model = trainMLP(trainRows);
const cm = Array.from({ length: 3 }, () => [0, 0, 0]);
for (const { x, y } of testRows) {
  const { pred } = predict(model, x);
  cm[y][pred] += 1;
}
const acc = (cm[0][0] + cm[1][1] + cm[2][2]) / testRows.length;
console.log(`Test Accuracy: ${acc.toFixed(3)} (${testRows.length} samples)`);
for (let c = 0; c < 3; c++) {
  const tp = cm[c][c];
  const fp = cm.reduce((s, r, idx) => (idx === c ? s : s + r[c]), 0);
  const fn = cm[c].reduce((s, v, idx) => (idx === c ? s : s + v), 0);
  const prec = tp / (tp + fp || 1);
  const rec = tp / (tp + fn || 1);
  const f1 = (2 * prec * rec) / (prec + rec || 1);
  console.log(`  ${CLASSES[c].padEnd(18)} Precision=${prec.toFixed(3)} Recall=${rec.toFixed(3)} F1=${f1.toFixed(3)}`);
}

const outPath = path.resolve("c:/Users/ahmed/Downloads/verity/frontend/src/utils/gaze_model.json");
fs.writeFileSync(outPath, JSON.stringify(model, null, 2), "utf8");
console.log("Saved", outPath);
