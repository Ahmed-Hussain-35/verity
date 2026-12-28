"""
Verity Gaze MLP Trainer (Google Colab Ready)
--------------------------------------------
Trains a lightweight 10 -> 24 -> 3 neural network matching frontend/src/utils/gazeModel.js
and exports gaze_model.json (< 25 KB), which runs 100% client-side in the browser (0 MB on Render).

Usage in Google Colab:
  1. !pip install -q mediapipe numpy pandas scikit-learn
  2. Upload CSV files exported from Verity's /proctor-lab page OR point IMAGE_DATASET_DIR
     to an extracted real gaze dataset (e.g., MPIIGaze / ColumbiaGaze folders: on_screen/,
     off_screen_side/, looking_down_lap/).
  3. Run this script and copy the generated gaze_model.json into:
     frontend/src/utils/gaze_model.json
"""

import glob
import json
import os
import urllib.request
import numpy as np
import pandas as pd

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

CSV_GLOB = os.environ.get("PROCTOR_CSV_GLOB", "./*.csv")
IMAGE_DATASET_DIR = os.environ.get("IMAGE_DATASET_DIR", "")
OUT_PATH = os.environ.get("GAZE_MODEL_OUT", "./gaze_model.json")
FACE_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "face_landmarker/face_landmarker/float16/1/face_landmarker.task"
)


def avg_pts(lm, indices):
    pts = [lm[i] for i in indices if i < len(lm)]
    if not pts:
        return None
    return (
        sum(p.x for p in pts) / len(pts),
        sum(p.y for p in pts) / len(pts),
    )


def extract_from_image_folder(root_dir):
    import cv2
    import mediapipe as mp
    from mediapipe.tasks import python
    from mediapipe.tasks.python import vision

    task_path = "face_landmarker.task"
    if not os.path.exists(task_path):
        urllib.request.urlretrieve(FACE_MODEL_URL, task_path)

    options = vision.FaceLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=task_path),
        output_face_blendshapes=True,
        num_faces=1,
    )
    detector = vision.FaceLandmarker.create_from_options(options)

    rows_x, rows_y = [], []
    baseline = {"yaw": 0.0, "pitch": 0.16, "irisX": 0.5, "irisY": 0.5}

    for cls_idx, cls_name in enumerate(CLASSES):
        cls_dir = os.path.join(root_dir, cls_name)
        if not os.path.isdir(cls_dir):
            continue
        for img_path in glob.glob(os.path.join(cls_dir, "*")):
            bgr = cv2.imread(img_path)
            if bgr is None:
                continue
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            res = detector.detect(mp_img)
            if not res.face_landmarks:
                continue
            lm = res.face_landmarks[0]
            nose = lm[1]
            r_out, r_in = lm[33], lm[133]
            l_in, l_out = lm[362], lm[263]
            top_h, chin = lm[10], lm[152]

            face_w = max(0.04, abs(l_out.x - r_out.x))
            face_h = max(0.05, abs(chin.y - top_h.y))
            yaw = (nose.x - (r_out.x + l_out.x) / 2) / face_w
            pitch = (nose.y - (r_out.y + l_out.y) / 2) / face_h

            r_iris = avg_pts(lm, [469, 470, 471, 472]) or (lm[468].x, lm[468].y)
            l_iris = avg_pts(lm, [474, 475, 476, 477]) or (lm[473].x, lm[473].y)
            r_x = (r_iris[0] - r_out.x) / max(0.005, r_in.x - r_out.x)
            l_x = (l_iris[0] - l_in.x) / max(0.005, l_out.x - l_in.x)
            r_y = (r_iris[1] - lm[159].y) / max(0.003, lm[145].y - lm[159].y)
            l_y = (l_iris[1] - lm[386].y) / max(0.003, lm[374].y - lm[386].y)
            iris_x = (r_x + l_x) / 2
            iris_y = (r_y + l_y) / 2

            bs = {}
            if res.face_blendshapes:
                bs = {c.category_name: c.score for c in res.face_blendshapes[0]}

            yaw_d = yaw - baseline["yaw"]
            pitch_d = pitch - baseline["pitch"]
            iris_dx = iris_x - baseline["irisX"]
            iris_dy = iris_y - baseline["irisY"]
            blink = max(bs.get("eyeBlinkLeft", 0.0), bs.get("eyeBlinkRight", 0.0))

            feat = [
                abs(yaw_d),
                max(0.0, pitch_d),
                max(0.0, -pitch_d),
                abs(iris_dx),
                max(0.0, iris_dy),
                max(0.0, -iris_dy),
                max(
                    bs.get("eyeLookOutLeft", 0.0),
                    bs.get("eyeLookInRight", 0.0),
                    bs.get("eyeLookInLeft", 0.0),
                    bs.get("eyeLookOutRight", 0.0),
                ),
                (bs.get("eyeLookDownLeft", 0.0) + bs.get("eyeLookDownRight", 0.0)) / 2,
                (bs.get("eyeLookUpLeft", 0.0) + bs.get("eyeLookUpRight", 0.0)) / 2,
                max(0.0, 1.0 - blink),
            ]
            rows_x.append(feat)
            rows_y.append(cls_idx)
    return rows_x, rows_y


def load_csvs(pattern):
    xs, ys = [], []
    for path in glob.glob(pattern):
        df = pd.read_csv(path)
        if not set(FEATURES + ["label"]).issubset(df.columns):
            continue
        df = df[df["label"].isin(CLASSES)]
        xs.extend(df[FEATURES].astype(np.float32).values.tolist())
        ys.extend([CLASSES.index(lbl) for lbl in df["label"].tolist()])
    return xs, ys


def train_mlp(X, y, hidden=24, epochs=350, lr=0.025, l2=1e-4):
    rng = np.random.default_rng(42)
    n_in = X.shape[1]
    n_out = len(CLASSES)

    W1 = rng.normal(0, np.sqrt(2.0 / n_in), size=(hidden, n_in))
    b1 = np.zeros(hidden)
    W2 = rng.normal(0, np.sqrt(2.0 / hidden), size=(n_out, hidden))
    b2 = np.zeros(n_out)

    counts = np.bincount(y, minlength=n_out).astype(np.float32)
    class_w = counts.sum() / np.maximum(1.0, counts * n_out)

    for ep in range(epochs):
        perm = rng.permutation(len(X))
        Xp, yp = X[perm], y[perm]
        z1 = Xp @ W1.T + b1
        a1 = np.maximum(0.0, z1)
        logits = a1 @ W2.T + b2
        logits -= logits.max(axis=1, keepdims=True)
        probs = np.exp(logits)
        probs /= probs.sum(axis=1, keepdims=True)

        oh = np.eye(n_out)[yp]
        sample_w = class_w[yp][:, None]
        dlogits = (probs - oh) * sample_w / len(Xp)

        dW2 = dlogits.T @ a1 + l2 * W2
        db2 = dlogits.sum(axis=0)
        da1 = dlogits @ W2
        dz1 = da1 * (z1 > 0)
        dW1 = dz1.T @ Xp + l2 * W1
        db1 = dz1.sum(axis=0)

        W2 -= lr * dW2
        b2 -= lr * db2
        W1 -= lr * dW1
        b1 -= lr * db1

        if (ep + 1) % 70 == 0:
            acc = (probs.argmax(axis=1) == yp).mean()
            print(f"Epoch {ep + 1}/{epochs} - weighted train acc: {acc:.3f}")

    return W1, b1, W2, b2


def main():
    xs, ys = load_csvs(CSV_GLOB)
    if IMAGE_DATASET_DIR:
        ix, iy = extract_from_image_folder(IMAGE_DATASET_DIR)
        xs.extend(ix)
        ys.extend(iy)

    if len(xs) < 30:
        raise SystemExit(
            f"Found only {len(xs)} labeled samples. Export CSVs from /proctor-lab or set IMAGE_DATASET_DIR."
        )

    X = np.array(xs, dtype=np.float32)
    y = np.array(ys, dtype=np.int64)
    idx = np.random.default_rng(7).permutation(len(X))
    split = max(1, int(len(X) * 0.8))
    X_tr, y_tr = X[idx[:split]], y[idx[:split]]
    X_va, y_va = X[idx[split:]], y[idx[split:]]

    W1, b1, W2, b2 = train_mlp(X_tr, y_tr)

    if len(X_va):
        a1 = np.maximum(0.0, X_va @ W1.T + b1)
        pred = (a1 @ W2.T + b2).argmax(axis=1)
        print(f"Validation accuracy ({len(X_va)} samples): {(pred == y_va).mean():.3f}")

    model_json = {
        "features": FEATURES,
        "classes": CLASSES,
        "W1": np.round(W1, 6).tolist(),
        "b1": np.round(b1, 6).tolist(),
        "W2": np.round(W2, 6).tolist(),
        "b2": np.round(b2, 6).tolist(),
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(model_json, f, indent=2)
    print(f"Exported lightweight browser gaze model -> {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes)")


if __name__ == "__main__":
    main()
