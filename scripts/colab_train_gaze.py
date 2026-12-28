"""
Verity Gaze MLP Trainer — Real Public Dataset (Google Colab Ready, Zero Manual Photos)
-------------------------------------------------------------------------------------
Trains a lightweight 10 -> 24 -> 3 neural network matching frontend/src/utils/gazeModel.js
on the public Columbia Gaze Dataset (56 subjects, ~5,880 real photos) using per-subject
neutral baseline (0P_0V_0H) normalization so features match Verity's live browser calibration.

Exports gaze_model.json (< 25 KB), running 100% client-side in the browser (0 MB on Render).

Google Colab Setup (paste into 2 cells, no webcam photos needed):
  Cell 1:
    !pip install -q mediapipe numpy pandas opencv-python-headless kagglehub

  Cell 2:
    import kagglehub, os
    path = kagglehub.dataset_download("michaelzaki/columbia_gaze_data_se")
    os.environ["COLUMBIA_DIR"] = path
    !python colab_train_gaze.py
"""

import glob
import json
import os
import re
import urllib.request
from collections import defaultdict
import numpy as np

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

COLUMBIA_DIR = os.environ.get("COLUMBIA_DIR", "")
IMAGE_DATASET_DIR = os.environ.get("IMAGE_DATASET_DIR", "")
OUT_PATH = os.environ.get("GAZE_MODEL_OUT", "./gaze_model.json")
FACE_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "face_landmarker/face_landmarker/float16/1/face_landmarker.task"
)

# Matches Columbia Gaze filenames like: 0001_2m_0P_10V_-15H.jpg
COLUMBIA_RE = re.compile(r"(\d+)_[^_]+_(-?\d+)P_(-?\d+)V_(-?\d+)H", re.IGNORECASE)


def avg_pts(lm, indices):
    pts = [lm[i] for i in indices if i < len(lm)]
    if not pts:
        return None
    return (sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts))


def get_face_detector():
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
    return vision.FaceLandmarker.create_from_options(options)


def raw_landmarks_to_metrics(res):
    if not res.face_landmarks:
        return None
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

    bs = {}
    if res.face_blendshapes:
        bs = {c.category_name: c.score for c in res.face_blendshapes[0]}

    return {
        "yaw": yaw,
        "pitch": pitch,
        "irisX": (r_x + l_x) / 2,
        "irisY": (r_y + l_y) / 2,
        "bs": bs,
    }


def metrics_to_features(m, baseline):
    bs = m["bs"]
    yaw_d = m["yaw"] - baseline["yaw"]
    pitch_d = m["pitch"] - baseline["pitch"]
    iris_dx = m["irisX"] - baseline["irisX"]
    iris_dy = m["irisY"] - baseline["irisY"]
    blink = max(bs.get("eyeBlinkLeft", 0.0), bs.get("eyeBlinkRight", 0.0))

    return [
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


def label_columbia(head_p, vert_v, horiz_h):
    # head_p: head yaw (-30..+30), vert_v: vertical pitch (-10, 0, +10), horiz_h: eye yaw (-15..+15)
    total_side = abs(head_p + horiz_h)
    if total_side >= 20 or abs(horiz_h) >= 15:
        return 1  # off_screen_side
    if vert_v <= -10 and total_side < 20:
        return 2  # looking_down_lap
    if abs(head_p) <= 15 and abs(horiz_h) <= 10 and vert_v >= 0:
        return 0  # on_screen
    return None  # skip ambiguous boundary angles


def extract_columbia_dataset(root_dir):
    import cv2
    import mediapipe as mp

    detector = get_face_detector()
    img_paths = [
        p
        for p in glob.glob(os.path.join(root_dir, "**", "*.*"), recursive=True)
        if p.lower().endswith((".jpg", ".jpeg", ".png"))
    ]
    print(f"Found {len(img_paths)} images in Columbia Gaze directory...")

    by_subject = defaultdict(list)
    for p in img_paths:
        m = COLUMBIA_RE.search(os.path.basename(p))
        if not m:
            continue
        subj, head_p, vert_v, horiz_h = m.group(1), int(m.group(2)), int(m.group(3)), int(m.group(4))
        by_subject[subj].append((p, head_p, vert_v, horiz_h))

    rows_x, rows_y, groups = [], [], []
    for subj, items in sorted(by_subject.items()):
        # Extract raw metrics first and calibrate per-subject using their 0P_0V_0H frame
        parsed = []
        baseline = None
        for p, hp, vv, hh in items:
            bgr = cv2.imread(p)
            if bgr is None:
                continue
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            res = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
            met = raw_landmarks_to_metrics(res)
            if not met:
                continue
            parsed.append((met, hp, vv, hh))
            if hp == 0 and vv == 0 and hh == 0:
                baseline = {"yaw": met["yaw"], "pitch": met["pitch"], "irisX": met["irisX"], "irisY": met["irisY"]}

        if not baseline or not parsed:
            continue

        for met, hp, vv, hh in parsed:
            lbl = label_columbia(hp, vv, hh)
            if lbl is None:
                continue
            rows_x.append(metrics_to_features(met, baseline))
            rows_y.append(lbl)
            groups.append(subj)

    return rows_x, rows_y, groups


def extract_from_image_folder(root_dir):
    import cv2
    import mediapipe as mp

    detector = get_face_detector()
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
            res = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
            met = raw_landmarks_to_metrics(res)
            if not met:
                continue
            rows_x.append(metrics_to_features(met, baseline))
            rows_y.append(cls_idx)
    return rows_x, rows_y


def train_mlp(X, y, hidden=24, epochs=400, lr=0.025, l2=1e-4):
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

        if (ep + 1) % 80 == 0:
            acc = (probs.argmax(axis=1) == yp).mean()
            print(f"Epoch {ep + 1}/{epochs} - weighted train acc: {acc:.3f}")

    return W1, b1, W2, b2


def main():
    xs, ys, groups = [], [], []
    if COLUMBIA_DIR:
        cx, cy, cg = extract_columbia_dataset(COLUMBIA_DIR)
        xs.extend(cx)
        ys.extend(cy)
        groups.extend(cg)

    if IMAGE_DATASET_DIR:
        ix, iy = extract_from_image_folder(IMAGE_DATASET_DIR)
        xs.extend(ix)
        ys.extend(iy)
        groups.extend(["folder"] * len(iy))

    if len(xs) < 30:
        raise SystemExit(
            "No dataset loaded. Set COLUMBIA_DIR (via kagglehub Columbia Gaze download) or IMAGE_DATASET_DIR."
        )

    X = np.array(xs, dtype=np.float32)
    y = np.array(ys, dtype=np.int64)

    # Subject-wise train/val split so validation checks unseen people
    uniq = sorted(set(groups))
    if len(uniq) >= 5:
        val_subjs = set(uniq[int(len(uniq) * 0.8):])
        val_mask = np.array([g in val_subjs for g in groups])
        X_tr, y_tr = X[~val_mask], y[~val_mask]
        X_va, y_va = X[val_mask], y[val_mask]
    else:
        idx = np.random.default_rng(7).permutation(len(X))
        split = max(1, int(len(X) * 0.8))
        X_tr, y_tr = X[idx[:split]], y[idx[:split]]
        X_va, y_va = X[idx[split:]], y[idx[split:]]

    print(f"Training on {len(X_tr)} frames across classes {np.bincount(y_tr, minlength=3).tolist()}...")
    W1, b1, W2, b2 = train_mlp(X_tr, y_tr)

    if len(X_va):
        a1 = np.maximum(0.0, X_va @ W1.T + b1)
        pred = (a1 @ W2.T + b2).argmax(axis=1)
        print(f"Unseen-subject validation accuracy ({len(X_va)} samples): {(pred == y_va).mean():.3f}")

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
