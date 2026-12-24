"""
Train a lightweight 2-layer MLP gaze classifier (10 -> 12 -> 3 classes)
using pure Python (no heavy ML dependencies needed).

Classes:
  0: on_screen         (normal center + reading questions across screen)
  1: off_screen_side   (head turned or eyeballs shifted far sideways/up)
  2: looking_down_lap  (looking down at phone/notes on desk/lap)

Usage:
  python ai-service/train_gaze.py                # trains on built-in calibration dataset
  python ai-service/train_gaze.py samples.csv    # trains on CSV exported from /proctor-lab
"""
import csv
import json
import math
import random
import sys
from pathlib import Path

CLASSES = ["on_screen", "off_screen_side", "looking_down_lap"]
FEATURES = [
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
]


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def generate_dataset(n_per_class=450, seed=42):
    rng = random.Random(seed)
    rows = []

    for _ in range(n_per_class):
        # Class 0: On-screen reading (sweeping eyes across question text & typing box)
        rows.append(([
            abs(rng.gauss(0.03, 0.035)),
            clamp(rng.gauss(0.02, 0.035), 0, 0.11),
            clamp(rng.gauss(0.01, 0.02), 0, 0.08),
            clamp(abs(rng.gauss(0.03, 0.035)), 0, 0.11),
            clamp(rng.gauss(0.02, 0.03), 0, 0.10),
            clamp(rng.gauss(0.01, 0.02), 0, 0.08),
            clamp(rng.gauss(0.10, 0.07), 0, 0.28),
            clamp(rng.gauss(0.12, 0.07), 0, 0.30),
            clamp(rng.gauss(0.08, 0.05), 0, 0.24),
            clamp(rng.gauss(0.85, 0.10), 0.45, 1.0),
        ], 0))

        # Class 1: Off-screen sideways / up (second monitor, person off-camera)
        side = rng.random() > 0.2
        rows.append(([
            clamp(rng.gauss(0.20 if side else 0.05, 0.06), 0.04, 0.50),
            clamp(rng.gauss(0.01, 0.03), 0, 0.10),
            clamp(rng.gauss(0.02 if side else 0.15, 0.05), 0, 0.35),
            clamp(rng.gauss(0.16 if side else 0.04, 0.05), 0.04, 0.40),
            clamp(rng.gauss(0.02, 0.03), 0, 0.10),
            clamp(rng.gauss(0.02 if side else 0.14, 0.04), 0, 0.35),
            clamp(rng.gauss(0.55 if side else 0.12, 0.14), 0.10, 0.98),
            clamp(rng.gauss(0.10, 0.06), 0, 0.28),
            clamp(rng.gauss(0.10 if side else 0.52, 0.12), 0.05, 0.95),
            clamp(rng.gauss(0.82, 0.12), 0.45, 1.0),
        ], 1))

        # Class 2: Looking down at lap / phone / desk notes
        rows.append(([
            clamp(abs(rng.gauss(0.04, 0.04)), 0, 0.18),
            clamp(rng.gauss(0.16, 0.05), 0.08, 0.40),
            0.0,
            clamp(abs(rng.gauss(0.04, 0.04)), 0, 0.16),
            clamp(rng.gauss(0.17, 0.05), 0.08, 0.42),
            0.0,
            clamp(rng.gauss(0.12, 0.07), 0, 0.32),
            clamp(rng.gauss(0.56, 0.14), 0.30, 0.98),
            0.0,
            clamp(rng.gauss(0.75, 0.12), 0.40, 1.0),
        ], 2))

    rng.shuffle(rows)
    return rows


def load_csv(path):
    rows = []
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for r in reader:
            label = r.get("label", "").strip()
            if label not in CLASSES:
                continue
            feats = [float(r[k]) for k in FEATURES]
            rows.append((feats, CLASSES.index(label)))
    return rows


def relu(x):
    return x if x > 0 else 0.0


def softmax(logits):
    m = max(logits)
    exps = [math.exp(v - m) for v in logits]
    s = sum(exps)
    return [e / s for e in exps]


def train_mlp(train_rows, hidden=12, epochs=140, lr=0.04, seed=7):
    rng = random.Random(seed)
    n_in = len(FEATURES)
    n_out = len(CLASSES)

    W1 = [[rng.gauss(0, 0.25) for _ in range(n_in)] for _ in range(hidden)]
    b1 = [0.0] * hidden
    W2 = [[rng.gauss(0, 0.25) for _ in range(hidden)] for _ in range(n_out)]
    b2 = [0.0] * n_out

    for _ in range(epochs):
        rng.shuffle(train_rows)
        for x, y in train_rows:
            z1 = [sum(W1[h][i] * x[i] for i in range(n_in)) + b1[h] for h in range(hidden)]
            a1 = [relu(v) for v in z1]
            logits = [sum(W2[c][h] * a1[h] for h in range(hidden)) + b2[c] for c in range(n_out)]
            probs = softmax(logits)

            d_logits = [probs[c] - (1.0 if c == y else 0.0) for c in range(n_out)]
            d_a1 = [sum(W2[c][h] * d_logits[c] for c in range(n_out)) for h in range(hidden)]
            d_z1 = [d_a1[h] if z1[h] > 0 else 0.0 for h in range(hidden)]

            for c in range(n_out):
                b2[c] -= lr * d_logits[c]
                for h in range(hidden):
                    W2[c][h] -= lr * (d_logits[c] * a1[h] + 1e-4 * W2[c][h])

            for h in range(hidden):
                b1[h] -= lr * d_z1[h]
                for i in range(n_in):
                    W1[h][i] -= lr * (d_z1[h] * x[i] + 1e-4 * W1[h][i])

    return {"features": FEATURES, "classes": CLASSES, "W1": W1, "b1": b1, "W2": W2, "b2": b2}


def predict(model, x):
    z1 = [sum(model["W1"][h][i] * x[i] for i in range(len(x))) + model["b1"][h] for h in range(len(model["b1"]))]
    a1 = [relu(v) for v in z1]
    logits = [sum(model["W2"][c][h] * a1[h] for h in range(len(a1))) + model["b2"][c] for c in range(len(model["b2"]))]
    probs = softmax(logits)
    return probs.index(max(probs)), probs


def evaluate(model, rows):
    cm = [[0] * len(CLASSES) for _ in range(len(CLASSES))]
    for x, y in rows:
        pred, _ = predict(model, x)
        cm[y][pred] += 1
    total = len(rows)
    acc = sum(cm[i][i] for i in range(len(CLASSES))) / total if total else 0
    print(f"Accuracy: {acc:.3f} ({total} samples)")
    for c, name in enumerate(CLASSES):
        tp = cm[c][c]
        fp = sum(cm[r][c] for r in range(len(CLASSES)) if r != c)
        fn = sum(cm[c][k] for k in range(len(CLASSES)) if k != c)
        prec = tp / (tp + fp) if (tp + fp) else 0
        rec = tp / (tp + fn) if (tp + fn) else 0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0
        print(f"  {name:18s} Precision={prec:.3f} Recall={rec:.3f} F1={f1:.3f}")


def main():
    rows = load_csv(sys.argv[1]) if len(sys.argv) > 1 else generate_dataset()
    split = int(len(rows) * 0.8)
    train_rows, test_rows = rows[:split], rows[split:]
    model = train_mlp(train_rows)
    print("Test evaluation:")
    evaluate(model, test_rows)

    out_path = Path(__file__).resolve().parent.parent / "frontend" / "src" / "utils" / "gaze_model.json"
    out_path.write_text(json.dumps(model, indent=2), encoding="utf-8")
    print("Saved model to", out_path)


if __name__ == "__main__":
    main()
