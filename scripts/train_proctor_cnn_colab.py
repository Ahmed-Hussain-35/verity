"""
Verity Standalone Deep Gaze CNN Trainer (PyTorch -> Quantized ONNX, Colab GPU Ready)
-----------------------------------------------------------------------------------
Trains a 6-channel paired MobileNetV3-Small CNN:
  Input:  [Current 160x160 face+eye crop (3ch), Personal Baseline 160x160 crop (3ch)]
  Output: 3 classes -> ["on_screen", "off_screen_side", "looking_down_lap"]

Why this architecture works on real webcams without using Render's 512 MB RAM:
  1. Comparing live face pixels against the user's own neutral baseline crop handles
     different laptop camera angles, chair heights, glasses, and lighting.
  2. Face-box cropping normalizes camera distance (40 cm vs 120 cm).
  3. Exports a ~2-5 MB ONNX model that runs client-side in the browser (0 MB on Render),
     or on an external inference space if preferred.

Google Colab Quickstart (select Runtime -> Change runtime type -> T4 GPU):
  Cell 1:
    !pip install -q torch torchvision mediapipe opencv-python-headless kagglehub onnx onnxruntime onnxscript
    !git clone -q https://github.com/Ahmed-Hussain-35/verity.git

  Cell 2 (Kaggle - authenticate first, then download):
    import kagglehub, os
    kagglehub.login()  # paste Kaggle username + API token from kaggle.com/settings
    try:
        os.environ["COLUMBIA_DIR"] = kagglehub.dataset_download("michaelzaki/columbia-gaze-data-se")
    except Exception:
        os.environ["COLUMBIA_DIR"] = kagglehub.dataset_download("michaelzaki/columbia_gaze_data_se")
    !python verity/scripts/train_proctor_cnn_colab.py

  Alternative if Kaggle blocks you (official Columbia CAVE page -> upload zip to Drive):
    1. Download "Columbia Gaze Data Set" from https://www.cs.columbia.edu/CAVE/databases/columbia_gaze/
    2. Put the zip in Google Drive (e.g. MyDrive/Columbia_Gaze_Data_Set.zip)
    3. Mount Drive in Colab and run:
       from google.colab import drive; drive.mount("/content/drive")
       import os; os.environ["COLUMBIA_ZIP"] = "/content/drive/MyDrive/Columbia_Gaze_Data_Set.zip"
       !python verity/scripts/train_proctor_cnn_colab.py

  Cell 3:
    from google.colab import files
    files.download("verity_proctor_cnn.onnx")
    files.download("verity_proctor_meta.json")
"""

import glob
import json
import os
import random
import re
import urllib.request
from collections import defaultdict

import cv2
import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset
from torchvision import models

CLASSES = ["on_screen", "off_screen_side", "looking_down_lap"]
IMG_SIZE = int(os.environ.get("PROCTOR_IMG_SIZE", "160"))
EPOCHS = int(os.environ.get("PROCTOR_EPOCHS", "22"))
BATCH_SIZE = int(os.environ.get("PROCTOR_BATCH_SIZE", "64"))
LR = float(os.environ.get("PROCTOR_LR", "4e-4"))

COLUMBIA_DIR = os.environ.get("COLUMBIA_DIR", "")
COLUMBIA_ZIP = os.environ.get("COLUMBIA_ZIP", "")
_DEFAULT_DRIVE_DIR = "/content/drive/MyDrive/verity_proctor" if os.path.isdir("/content/drive/MyDrive") else "."
SAVE_DIR = os.environ.get("SAVE_DIR", _DEFAULT_DRIVE_DIR)
CACHE_PATH = os.environ.get("CACHE_PATH", os.path.join(SAVE_DIR, "columbia_eye_cache_v2.npz"))
CKPT_PATH = os.environ.get("CKPT_PATH", os.path.join(SAVE_DIR, "verity_proctor_ckpt_v2.pt"))
OUT_ONNX = os.environ.get("OUT_ONNX", "./verity_proctor_cnn.onnx")
OUT_META = os.environ.get("OUT_META", "./verity_proctor_meta.json")

FACE_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "face_landmarker/face_landmarker/float16/1/face_landmarker.task"
)
COLUMBIA_RE = re.compile(r"(\d+)_[^_]+_(-?\d+)P_(-?\d+)V_(-?\d+)H", re.IGNORECASE)

MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def seed_everything(seed=42):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def get_face_landmarker():
    import mediapipe as mp
    from mediapipe.tasks import python
    from mediapipe.tasks.python import vision

    task_path = "face_landmarker.task"
    if not os.path.exists(task_path) or os.path.getsize(task_path) < 500_000:
        print("Downloading face_landmarker.task for tight face+eye box alignment...")
        urllib.request.urlretrieve(FACE_MODEL_URL, task_path)

    opts = vision.FaceLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=task_path),
        num_faces=1,
        min_face_detection_confidence=0.4,
    )
    return vision.FaceLandmarker.create_from_options(opts)


def crop_face_region(bgr, detector):
    import mediapipe as mp

    h, w = bgr.shape[:2]
    # Downscale giant DSLR frames (e.g. 5184x3456) to <=720px before MediaPipe for 15x faster preprocessing
    max_dim = max(h, w)
    if max_dim > 720:
        scale = 720.0 / max_dim
        bgr = cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        h, w = bgr.shape[:2]

    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    res = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    if not res.face_landmarks:
        return None

    lm = res.face_landmarks[0]
    r_outer = lm[33]
    l_outer = lm[263]
    eye_span = float(np.hypot((l_outer.x - r_outer.x) * w, (l_outer.y - r_outer.y) * h))

    if eye_span >= 18.0:
        # Tight periocular + upper-face crop (~2.2x higher iris resolution than full-head crop)
        cx = ((r_outer.x + l_outer.x) * 0.5) * w
        cy = ((r_outer.y + l_outer.y) * 0.5) * h + 0.06 * eye_span
        side = eye_span * 1.75
    else:
        xs = [p.x * w for p in lm]
        ys = [p.y * h for p in lm]
        x1, x2 = min(xs), max(xs)
        y1, y2 = min(ys), max(ys)
        bw = max(20.0, x2 - x1)
        bh = max(20.0, y2 - y1)
        side = max(bw, bh) * 0.82
        cx = (x1 + x2) / 2.0
        cy = y1 + bh * 0.36

    sx1 = max(0, int(cx - side / 2.0))
    sy1 = max(0, int(cy - side / 2.0))
    sx2 = min(w, int(cx + side / 2.0))
    sy2 = min(h, int(cy + side / 2.0))
    if sx2 - sx1 < 24 or sy2 - sy1 < 24:
        return None

    crop = rgb[sy1:sy2, sx1:sx2]
    return cv2.resize(crop, (IMG_SIZE, IMG_SIZE), interpolation=cv2.INTER_AREA)


def label_columbia(head_p, vert_v, horiz_h):
    # In Columbia Gaze, H (-15..+15) and V (-10, 0, +10) are ALREADY camera-relative angles
    # (0V_0H means eye contact with the camera even when head pose P = +-30).
    if abs(horiz_h) >= 15:
        return 1  # off_screen_side
    if vert_v <= -10:
        return 2  # looking_down_lap
    if abs(horiz_h) <= 10 and vert_v >= 0:
        return 0  # on_screen
    return None


def load_columbia_pairs(root_dir, cache_path="columbia_crops_cache.npz"):
    if os.path.exists(cache_path):
        print(f"Loading cached face crops from {cache_path}...")
        data = np.load(cache_path, allow_pickle=False)
        return (
            data["curr"],
            data["base"],
            data["labels"],
            data["subjects"].astype(str),
        )

    detector = get_face_landmarker()
    img_paths = [
        p
        for p in glob.glob(os.path.join(root_dir, "**", "*.*"), recursive=True)
        if p.lower().endswith((".jpg", ".jpeg", ".png"))
    ]
    print(f"Scanning {len(img_paths)} Columbia Gaze images...", flush=True)

    by_subj = defaultdict(list)
    for p in img_paths:
        m = COLUMBIA_RE.search(os.path.basename(p))
        if not m:
            continue
        subj, hp, vv, hh = m.group(1), int(m.group(2)), int(m.group(3)), int(m.group(4))
        by_subj[subj].append((p, hp, vv, hh))

    curr_list, base_list, labels, subjects = [], [], [], []
    parsed_subjs = 0

    for subj, items in sorted(by_subj.items()):
        crops = []
        baseline_crop = None
        for p, hp, vv, hh in items:
            use_reduced = p.lower().endswith((".jpg", ".jpeg")) and os.path.getsize(p) > 400_000
            flag = getattr(cv2, "IMREAD_REDUCED_COLOR_4", cv2.IMREAD_COLOR) if use_reduced else cv2.IMREAD_COLOR
            bgr = cv2.imread(p, flag)
            if bgr is None:
                continue
            crop = crop_face_region(bgr, detector)
            if crop is None:
                continue
            crops.append((crop, hp, vv, hh))
            if hp == 0 and vv == 0 and hh == 0:
                baseline_crop = crop

        if baseline_crop is None:
            # Fallback to neutral-head 0P_0V_+-5H if exact 0_0_0 failed detection
            for crop, hp, vv, hh in crops:
                if hp == 0 and vv == 0 and abs(hh) <= 5:
                    baseline_crop = crop
                    break
        if baseline_crop is None or not crops:
            continue

        parsed_subjs += 1
        for crop, hp, vv, hh in crops:
            lbl = label_columbia(hp, vv, hh)
            if lbl is None:
                continue
            curr_list.append(crop)
            base_list.append(baseline_crop)
            labels.append(lbl)
            subjects.append(subj)

        if parsed_subjs % 2 == 0 or parsed_subjs == 1:
            print(f"  Aligned {parsed_subjs}/{len(by_subj)} subjects ({len(labels)} pairs)...", flush=True)

    curr_arr = np.asarray(curr_list, dtype=np.uint8)
    base_arr = np.asarray(base_list, dtype=np.uint8)
    lbl_arr = np.asarray(labels, dtype=np.int64)
    subj_arr = np.asarray(subjects)

    np.savez_compressed(cache_path, curr=curr_arr, base=base_arr, labels=lbl_arr, subjects=subj_arr)
    print(f"Cached {len(lbl_arr)} pairs across {parsed_subjs} subjects -> {cache_path}")
    return curr_arr, base_arr, lbl_arr, subj_arr


def augment_webcam_noise(img_rgb):
    out = img_rgb.astype(np.float32)
    # Brightness / contrast jitter matching real laptop rooms
    alpha = random.uniform(0.75, 1.25)
    beta = random.uniform(-22, 22)
    out = np.clip(out * alpha + beta, 0, 255).astype(np.uint8)

    # Mild webcam blur or JPEG artifacts
    if random.random() < 0.3:
        out = cv2.GaussianBlur(out, (3, 3), 0)
    if random.random() < 0.35:
        q = random.randint(45, 88)
        ok, enc = cv2.imencode(".jpg", cv2.cvtColor(out, cv2.COLOR_RGB2BGR), [int(cv2.IMWRITE_JPEG_QUALITY), q])
        if ok:
            dec = cv2.imdecode(enc, cv2.IMREAD_COLOR)
            if dec is not None:
                out = cv2.cvtColor(dec, cv2.COLOR_BGR2RGB)

    # Slight face-box jitter (+-5% translation/scale)
    if random.random() < 0.5:
        dx = random.randint(-7, 7)
        dy = random.randint(-7, 7)
        M = np.float32([[1, 0, dx], [0, 1, dy]])
        out = cv2.warpAffine(out, M, (IMG_SIZE, IMG_SIZE), borderMode=cv2.BORDER_REFLECT_101)
    return out


class PairedGazeDataset(Dataset):
    def __init__(self, curr, base, labels, train=True):
        self.curr = curr
        self.base = base
        self.labels = labels
        self.train = train

    def __len__(self):
        return len(self.labels)

    def _norm_chw(self, img):
        arr = (img.astype(np.float32) / 255.0 - MEAN) / STD
        return np.transpose(arr, (2, 0, 1))

    def __getitem__(self, idx):
        c = self.curr[idx]
        b = self.base[idx]
        y = int(self.labels[idx])

        if self.train:
            if random.random() < 0.5:
                # Mirroring both current & baseline preserves class labels symmetrically
                c = np.ascontiguousarray(c[:, ::-1, :])
                b = np.ascontiguousarray(b[:, ::-1, :])
            c = augment_webcam_noise(c)
            b = augment_webcam_noise(b)

        x6 = np.concatenate([self._norm_chw(c), self._norm_chw(b)], axis=0)
        return torch.from_numpy(x6), torch.tensor(y, dtype=torch.long)


def build_paired_mobilenet_v3(num_classes=3, dropout=0.25):
    weights = models.MobileNet_V3_Small_Weights.DEFAULT
    net = models.mobilenet_v3_small(weights=weights)

    # Expand 1st conv layer from 3 RGB channels to 6 channels [current_rgb, baseline_rgb]
    old_conv = net.features[0][0]
    new_conv = nn.Conv2d(
        in_channels=6,
        out_channels=old_conv.out_channels,
        kernel_size=old_conv.kernel_size,
        stride=old_conv.stride,
        padding=old_conv.padding,
        bias=old_conv.bias is not None,
    )
    with torch.no_grad():
        new_conv.weight[:, :3] = old_conv.weight * 0.5
        new_conv.weight[:, 3:] = old_conv.weight * 0.5
    net.features[0][0] = new_conv

    in_feat = net.classifier[0].in_features
    net.classifier = nn.Sequential(
        nn.Linear(in_feat, 256),
        nn.Hardswish(),
        nn.Dropout(p=dropout),
        nn.Linear(256, num_classes),
    )
    return net


def evaluate(net, loader, device):
    net.eval()
    preds, trues = [], []
    with torch.no_grad():
        for x, y in loader:
            logits = net(x.to(device))
            preds.append(logits.argmax(dim=1).cpu().numpy())
            trues.append(y.numpy())
    pred = np.concatenate(preds)
    true = np.concatenate(trues)
    acc = float((pred == true).mean())

    cm = np.zeros((len(CLASSES), len(CLASSES)), dtype=int)
    for t, p in zip(true, pred):
        cm[t, p] += 1
    f1s = []
    for i in range(len(CLASSES)):
        tp = cm[i, i]
        prec = tp / max(1, cm[:, i].sum())
        rec = tp / max(1, cm[i, :].sum())
        f1s.append(2 * prec * rec / max(1e-9, prec + rec))
    return acc, float(np.mean(f1s)), cm


def export_onnx_and_verify(net, onnx_path):
    import onnxruntime as ort

    net_cpu = net.to("cpu").eval()
    dummy = torch.randn(1, 6, IMG_SIZE, IMG_SIZE, dtype=torch.float32)
    raw_path = onnx_path + ".fp32.tmp"

    export_kwargs = dict(
        input_names=["paired_face"],
        output_names=["logits"],
        dynamic_axes={"paired_face": {0: "batch"}, "logits": {0: "batch"}},
        opset_version=17,
    )
    try:
        torch.onnx.export(net_cpu, dummy, raw_path, dynamo=False, **export_kwargs)
    except TypeError:
        torch.onnx.export(net_cpu, dummy, raw_path, **export_kwargs)

    # Quantize linear MatMul/Gemm layers only so onnxruntime-web (WASM/WebGL) stays 100% compatible
    try:
        from onnxruntime.quantization import QuantType, quantize_dynamic

        quantize_dynamic(
            raw_path,
            onnx_path,
            weight_type=QuantType.QUInt8,
            op_types_to_quantize=["MatMul", "Gemm"],
        )
        os.remove(raw_path)
        quantized = True
    except Exception:
        os.replace(raw_path, onnx_path)
        quantized = False

    with torch.no_grad():
        pt_out = net_cpu(dummy).numpy()
    sess = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
    ort_out = sess.run(["logits"], {"paired_face": dummy.numpy()})[0]
    max_diff = float(np.max(np.abs(pt_out - ort_out)))
    size_mb = os.path.getsize(onnx_path) / (1024 * 1024)
    print(f"\nExported ONNX -> {onnx_path} ({size_mb:.2f} MB, quantized={quantized}, PyTorch-ONNX max_diff={max_diff:.5f})")
    return size_mb, quantized, max_diff


def main():
    seed_everything(42)
    os.makedirs(SAVE_DIR, exist_ok=True)
    columbia_dir = COLUMBIA_DIR
    zip_path = COLUMBIA_ZIP or (columbia_dir if columbia_dir and os.path.isfile(columbia_dir) and columbia_dir.lower().endswith(".zip") else "")
    if not os.path.exists(CACHE_PATH):
        if zip_path and os.path.isfile(zip_path):
            import zipfile
            extract_dir = "/content/columbia_gaze_extracted" if os.path.isdir("/content") else "./columbia_gaze_extracted"
            if not os.path.isdir(extract_dir) or not os.listdir(extract_dir):
                print(f"[zip] Extracting {zip_path} -> {extract_dir} ...", flush=True)
                with zipfile.ZipFile(zip_path, "r") as zf:
                    zf.extractall(extract_dir)
            columbia_dir = extract_dir
        if not columbia_dir or not os.path.isdir(columbia_dir):
            raise SystemExit("Set COLUMBIA_DIR (folder) or COLUMBIA_ZIP (.zip path) before running.")

    curr, base, labels, subjects = load_columbia_pairs(columbia_dir, cache_path=CACHE_PATH)
    if len(labels) < 100:
        raise SystemExit(f"Insufficient aligned samples ({len(labels)}). Check COLUMBIA_DIR path.")

    uniq_subjs = sorted(set(subjects.tolist()))
    val_subjs = set(uniq_subjs[int(len(uniq_subjs) * 0.8) :])
    val_mask = np.array([s in val_subjs for s in subjects])

    X_tr_c, X_tr_b, y_tr = curr[~val_mask], base[~val_mask], labels[~val_mask]
    X_va_c, X_va_b, y_va = curr[val_mask], base[val_mask], labels[val_mask]
    print(
        f"Train pairs: {len(y_tr)} ({len(uniq_subjs) - len(val_subjs)} subjects) | "
        f"Unseen Val pairs: {len(y_va)} ({len(val_subjs)} subjects)"
    )

    tr_ds = PairedGazeDataset(X_tr_c, X_tr_b, y_tr, train=True)
    va_ds = PairedGazeDataset(X_va_c, X_va_b, y_va, train=False)
    use_cuda = torch.cuda.is_available()
    tr_loader = DataLoader(tr_ds, batch_size=BATCH_SIZE, shuffle=True, num_workers=2, pin_memory=use_cuda)
    va_loader = DataLoader(va_ds, batch_size=BATCH_SIZE, shuffle=False, num_workers=2, pin_memory=use_cuda)

    device = torch.device("cuda" if use_cuda else "cpu")
    print(f"Training Paired MobileNetV3-Small on {device} (saving cache/checkpoints to {SAVE_DIR})...")
    if not use_cuda:
        print("WARNING: Running on CPU! In Colab go to Runtime -> Change runtime type -> T4 GPU to train ~20x faster.", flush=True)
    net = build_paired_mobilenet_v3(num_classes=len(CLASSES)).to(device)

    counts = np.bincount(y_tr, minlength=len(CLASSES)).astype(np.float32)
    weights = torch.tensor(counts.sum() / np.maximum(1.0, counts * len(CLASSES)), device=device)
    criterion = nn.CrossEntropyLoss(weight=weights, label_smoothing=0.05)
    optimizer = torch.optim.AdamW(net.parameters(), lr=LR, weight_decay=2e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)

    start_ep = 1
    best_f1 = -1.0
    best_state = None
    best_stats = None

    if os.path.exists(CKPT_PATH):
        try:
            ckpt = torch.load(CKPT_PATH, map_location="cpu", weights_only=False)
            net.load_state_dict(ckpt["model"])
            optimizer.load_state_dict(ckpt["optimizer"])
            scheduler.load_state_dict(ckpt["scheduler"])
            start_ep = int(ckpt["epoch"]) + 1
            best_f1 = float(ckpt["best_f1"])
            best_state = ckpt["best_state"]
            best_stats = ckpt["best_stats"]
            print(f"[resume] Loaded checkpoint at epoch {ckpt['epoch']}/{EPOCHS} (best Macro-F1={best_f1:.3f})", flush=True)
        except Exception as exc:
            print(f"[resume] Ignored incompatible checkpoint ({exc}); starting fresh.", flush=True)

    for ep in range(start_ep, EPOCHS + 1):
        net.train()
        total_loss = 0.0
        for x, y in tr_loader:
            x, y = x.to(device), y.to(device)
            optimizer.zero_grad()
            loss = criterion(net(x), y)
            loss.backward()
            optimizer.step()
            total_loss += float(loss.item()) * len(y)
        scheduler.step()

        acc, macro_f1, cm = evaluate(net, va_loader, device)
        print(f"Epoch {ep:02d}/{EPOCHS} | loss={total_loss / len(y_tr):.4f} | unseen_val_acc={acc:.3f} | macro_f1={macro_f1:.3f}", flush=True)
        if macro_f1 >= best_f1:
            best_f1 = macro_f1
            best_state = {k: v.cpu().clone() for k, v in net.state_dict().items()}
            best_stats = (acc, macro_f1, cm)

        torch.save(
            {
                "epoch": ep,
                "model": {k: v.cpu() for k, v in net.state_dict().items()},
                "optimizer": optimizer.state_dict(),
                "scheduler": scheduler.state_dict(),
                "best_f1": best_f1,
                "best_state": best_state,
                "best_stats": best_stats,
            },
            CKPT_PATH,
        )

    net.load_state_dict(best_state)
    acc, macro_f1, cm = best_stats
    print(f"\nBest Unseen-Subject Validation -> Accuracy: {acc:.3f}, Macro-F1: {macro_f1:.3f}")
    print("Confusion Matrix (rows=true, cols=pred):")
    print("  " + "  ".join(f"{c[:9]:>9}" for c in CLASSES))
    for i, c in enumerate(CLASSES):
        print("  " + "  ".join(f"{cm[i, j]:>9d}" for j in range(len(CLASSES))) + f"  | {c}")

    size_mb, quantized, max_diff = export_onnx_and_verify(net, OUT_ONNX)
    meta = {
        "architecture": "mobilenet_v3_small_paired_6ch",
        "inputName": "paired_face",
        "outputName": "logits",
        "imgSize": IMG_SIZE,
        "channels": 6,
        "mean": MEAN.tolist(),
        "std": STD.tolist(),
        "classes": CLASSES,
        "unseenValAccuracy": round(acc, 4),
        "unseenValMacroF1": round(macro_f1, 4),
        "modelSizeMB": round(size_mb, 3),
        "quantized": quantized,
        "onnxParityDiff": round(max_diff, 5),
    }
    with open(OUT_META, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    print(f"Saved model metadata -> {OUT_META}")

    if os.path.abspath(SAVE_DIR) != os.path.abspath("."):
        import shutil
        shutil.copy2(OUT_ONNX, os.path.join(SAVE_DIR, os.path.basename(OUT_ONNX)))
        shutil.copy2(OUT_META, os.path.join(SAVE_DIR, os.path.basename(OUT_META)))
        print(f"Backed up ONNX & meta to Drive -> {SAVE_DIR}")


if __name__ == "__main__":
    main()
