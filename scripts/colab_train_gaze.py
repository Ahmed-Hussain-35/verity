"""
Verity Gaze Feature-Space MLP Trainer (Google Colab Ready, <15 KB JSON, 0 MB on Render)
---------------------------------------------------------------------------------------
Extracts MediaPipe 478 Eye/Iris Landmarks + Neural Face Blendshapes from the Columbia
Gaze Dataset (~5,880 real photos, 56 subjects), normalizes per subject against 0P_0V_0H,
and trains a 10 -> 48 -> 3 MLP matching frontend/src/utils/gazeModel.js verbatim.

Why this gives higher unseen-subject accuracy AND keeps Render at 0 MB RAM:
  1. Uses MediaPipe's pretrained iris + eye-look blendshapes instead of raw 160px pixels.
  2. Outputs gaze_model.json (~10 KB) that runs natively in Chrome (<0.1 ms, 0 MB on Render).

Colab Quickstart:
  !pip install -q mediapipe numpy opencv-python-headless
  !rm -rf verity && git clone -q https://github.com/Ahmed-Hussain-35/verity.git
  !python verity/scripts/colab_train_gaze.py
"""

import glob
import json
import os
import re
import urllib.request
import zipfile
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
COLUMBIA_ZIP = os.environ.get("COLUMBIA_ZIP", "")
IMAGE_DATASET_DIR = os.environ.get("IMAGE_DATASET_DIR", "")
CACHE_PATH = os.environ.get("MP_CACHE_PATH", "./columbia_mp_features_cache.npz")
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
    # In Columbia Gaze, H (-15..+15) and V (-10, 0, +10) are camera-relative angles
    # (0V_0H means eye contact with the camera even when head pose P = +-30).
    if abs(horiz_h) >= 15:
        return 1  # off_screen_side
    if vert_v <= -10:
        return 2  # looking_down_lap
    if abs(horiz_h) <= 10 and vert_v >= 0:
        return 0  # on_screen
    return None


def extract_columbia_dataset(root_dir):
    import cv2
    import mediapipe as mp

    if os.path.exists(CACHE_PATH):
        print(f"Loading cached MediaPipe features from {CACHE_PATH}...", flush=True)
        d = np.load(CACHE_PATH, allow_pickle=False)
        return d["X"].tolist(), d["y"].tolist(), d["groups"].astype(str).tolist()

    detector = get_face_detector()
    img_paths = [
        p
        for p in glob.glob(os.path.join(root_dir, "**", "*.*"), recursive=True)
        if p.lower().endswith((".jpg", ".jpeg", ".png"))
    ]
    print(f"Found {len(img_paths)} images in Columbia Gaze directory...", flush=True)

    by_subject = defaultdict(list)
    for p in img_paths:
        m = COLUMBIA_RE.search(os.path.basename(p))
        if not m:
            continue
        subj, head_p, vert_v, horiz_h = m.group(1), int(m.group(2)), int(m.group(3)), int(m.group(4))
        by_subject[subj].append((p, head_p, vert_v, horiz_h))

    rows_x, rows_y, groups = [], [], []
    parsed_subjs = 0
    for subj, items in sorted(by_subject.items()):
        parsed = []
        baseline = None
        for p, hp, vv, hh in items:
            use_reduced = p.lower().endswith((".jpg", ".jpeg")) and os.path.getsize(p) > 400_000
            flag = getattr(cv2, "IMREAD_REDUCED_COLOR_4", cv2.IMREAD_COLOR) if use_reduced else cv2.IMREAD_COLOR
            bgr = cv2.imread(p, flag)
            if bgr is None:
                continue
            h, w = bgr.shape[:2]
            if max(h, w) > 720:
                s = 720.0 / max(h, w)
                bgr = cv2.resize(bgr, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            res = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
            met = raw_landmarks_to_metrics(res)
            if not met:
                continue
            parsed.append((met, hp, vv, hh))
            if hp == 0 and vv == 0 and hh == 0:
                baseline = {"yaw": met["yaw"], "pitch": met["pitch"], "irisX": met["irisX"], "irisY": met["irisY"]}

        if baseline is None:
            for met, hp, vv, hh in parsed:
                if hp == 0 and vv == 0 and abs(hh) <= 5:
                    baseline = {"yaw": met["yaw"], "pitch": met["pitch"], "irisX": met["irisX"], "irisY": met["irisY"]}
                    break
        if not baseline or not parsed:
            continue

        parsed_subjs += 1
        for met, hp, vv, hh in parsed:
            lbl = label_columbia(hp, vv, hh)
            if lbl is None:
                continue
            rows_x.append(metrics_to_features(met, baseline))
            rows_y.append(lbl)
            groups.append(subj)

        if parsed_subjs % 4 == 0 or parsed_subjs == 1:
            print(f"  Extracted features for {parsed_subjs}/{len(by_subject)} subjects ({len(rows_y)} samples)...", flush=True)

    np.savez_compressed(
        CACHE_PATH,
        X=np.asarray(rows_x, dtype=np.float32),
        y=np.asarray(rows_y, dtype=np.int64),
        groups=np.asarray(groups),
    )
    print(f"Saved feature cache -> {CACHE_PATH}", flush=True)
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


def eval_predictions(X, y, W1, b1, W2, b2):
    a1 = np.maximum(0.0, X @ W1.T + b1)
    pred = (a1 @ W2.T + b2).argmax(axis=1)
    acc = float((pred == y).mean())
    cm = np.zeros((len(CLASSES), len(CLASSES)), dtype=int)
    for t, p in zip(y, pred):
        cm[t, p] += 1
    f1s = []
    for i in range(len(CLASSES)):
        tp = cm[i, i]
        prec = tp / max(1, cm[:, i].sum())
        rec = tp / max(1, cm[i, :].sum())
        f1s.append(2 * prec * rec / max(1e-9, prec + rec))
    return acc, float(np.mean(f1s)), cm


def train_mlp(X_tr, y_tr, X_va=None, y_va=None, hidden=48, epochs=900, lr=0.012, l2=3e-4, drop_p=0.12):
    rng = np.random.default_rng(42)
    n_in = X_tr.shape[1]
    n_out = len(CLASSES)

    W1 = rng.normal(0, np.sqrt(2.0 / n_in), size=(hidden, n_in))
    b1 = np.zeros(hidden)
    W2 = rng.normal(0, np.sqrt(2.0 / hidden), size=(n_out, hidden))
    b2 = np.zeros(n_out)

    # Adam moments
    params = [W1, b1, W2, b2]
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]

    counts = np.bincount(y_tr, minlength=n_out).astype(np.float32)
    class_w = counts.sum() / np.maximum(1.0, counts * n_out)

    best_f1 = -1.0
    best_weights = None
    best_stats = None

    for ep in range(1, epochs + 1):
        perm = rng.permutation(len(X_tr))
        Xp, yp = X_tr[perm], y_tr[perm]
        z1 = Xp @ W1.T + b1
        a1_raw = np.maximum(0.0, z1)
        mask = (rng.random(a1_raw.shape) >= drop_p).astype(np.float32) / max(1e-6, 1.0 - drop_p)
        a1 = a1_raw * mask

        logits = a1 @ W2.T + b2
        logits -= logits.max(axis=1, keepdims=True)
        probs = np.exp(logits)
        probs /= probs.sum(axis=1, keepdims=True)

        oh = np.eye(n_out)[yp]
        sample_w = class_w[yp][:, None]
        dlogits = (probs - oh) * sample_w / len(Xp)

        dW2 = dlogits.T @ a1 + l2 * W2
        db2 = dlogits.sum(axis=0)
        da1 = (dlogits @ W2) * mask
        dz1 = da1 * (z1 > 0)
        dW1 = dz1.T @ Xp + l2 * W1
        db1 = dz1.sum(axis=0)

        step_lr = lr * 0.5 * (1.0 + np.cos(np.pi * ep / epochs))
        grads = [dW1, db1, dW2, db2]
        for idx, (p, g) in enumerate(zip(params, grads)):
            m[idx] = 0.9 * m[idx] + 0.1 * g
            v[idx] = 0.999 * v[idx] + 0.001 * (g * g)
            m_hat = m[idx] / (1.0 - 0.9 ** ep)
            v_hat = v[idx] / (1.0 - 0.999 ** ep)
            p -= step_lr * m_hat / (np.sqrt(v_hat) + 1e-8)

        if X_va is not None and len(X_va) and (ep % 50 == 0 or ep == epochs):
            va_acc, va_f1, va_cm = eval_predictions(X_va, y_va, W1, b1, W2, b2)
            if va_f1 >= best_f1:
                best_f1 = va_f1
                best_weights = (W1.copy(), b1.copy(), W2.copy(), b2.copy())
                best_stats = (va_acc, va_f1, va_cm)
            if ep % 150 == 0 or ep == epochs:
                tr_acc = float((probs.argmax(axis=1) == yp).mean())
                print(f"Epoch {ep:03d}/{epochs} | train_acc={tr_acc:.3f} | unseen_val_acc={va_acc:.3f} | macro_f1={va_f1:.3f}", flush=True)

    if best_weights is not None:
        return best_weights, best_stats
    return (W1, b1, W2, b2), None


def main():
    columbia_dir = COLUMBIA_DIR
    if not os.path.exists(CACHE_PATH) and not columbia_dir and COLUMBIA_ZIP and os.path.isfile(COLUMBIA_ZIP):
        extract_dir = "/content/columbia_gaze_extracted" if os.path.isdir("/content") else "./columbia_gaze_extracted"
        if not os.path.isdir(extract_dir) or not os.listdir(extract_dir):
            print(f"[zip] Extracting {COLUMBIA_ZIP} -> {extract_dir} ...", flush=True)
            with zipfile.ZipFile(COLUMBIA_ZIP, "r") as zf:
                zf.extractall(extract_dir)
        columbia_dir = extract_dir

    xs, ys, groups = [], [], []
    if os.path.exists(CACHE_PATH) or columbia_dir:
        cx, cy, cg = extract_columbia_dataset(columbia_dir)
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
            "No dataset loaded. Set COLUMBIA_DIR, COLUMBIA_ZIP, or IMAGE_DATASET_DIR."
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

    print(f"Training 10->48->3 MLP on {len(X_tr)} frames across classes {np.bincount(y_tr, minlength=3).tolist()}...")
    (W1, b1, W2, b2), best_stats = train_mlp(X_tr, y_tr, X_va, y_va)

    if best_stats is not None:
        acc, macro_f1, cm = best_stats
        print(f"\nBest Unseen-Subject Validation ({len(X_va)} samples) -> Accuracy: {acc:.3f}, Macro-F1: {macro_f1:.3f}")
        print("Confusion Matrix (rows=true, cols=pred):")
        print("  " + "  ".join(f"{c[:9]:>9}" for c in CLASSES))
        for i, c in enumerate(CLASSES):
            print("  " + "  ".join(f"{cm[i, j]:>9d}" for j in range(len(CLASSES))) + f"  | {c}")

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
    print(f"Exported lightweight browser gaze model -> {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes, 0 MB on Render)")


if __name__ == "__main__":
    main()
