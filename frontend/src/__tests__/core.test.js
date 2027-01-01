import { describe, expect, it } from "vitest";
import { extractGazeFeatures, predictGaze } from "../utils/gazeModel.js";
import { MAX_CALIBRATION_BOUNDS, sanitizeBounds } from "../utils/proctor.js";
import { buildZipBlob } from "../utils/zip.js";

describe("Frontend core utilities", () => {
  it("extracts 10 gaze features and predicts valid probability distribution", () => {
    const baseline = { yaw: 0.0, pitch: 0.14, irisX: 0.5, irisY: 0.5 };
    const centered = { yaw: 0.0, pitch: 0.14, irisX: 0.5, irisY: 0.5 };
    const feats = extractGazeFeatures(centered, baseline, {
      lookLeft: 0,
      lookRight: 0,
      lookDown: 0,
      lookUp: 0,
      eyeOpen: 0.92,
    });
    expect(feats).toHaveLength(10);
    const pred = predictGaze(feats);
    const sum = pred.probs.on_screen + pred.probs.off_screen_side + pred.probs.looking_down_lap;
    expect(sum).toBeCloseTo(1, 5);
    expect(["on_screen", "off_screen_side", "looking_down_lap"]).toContain(pred.label);
  });

  it("builds a valid ZIP archive with PK local header signature", async () => {
    const blob = buildZipBlob([
      { name: "hello.txt", data: "verity-test" },
      { name: "sample.bin", data: new Uint8Array([1, 2, 3, 4]) },
    ]);
    expect(blob.size).toBeGreaterThan(50);
    const buf = new Uint8Array(await blob.arrayBuffer());
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });

  it("clamps tampered or extreme gaze calibration bounds inside MAX_CALIBRATION_BOUNDS", () => {
    const clamped = sanitizeBounds({
      userCalibrated: true,
      eyeballCalibrated: true,
      maxPitchDown: 9.9,
      maxYawSide: 5.0,
      maxIrisDown: 0.001,
    });
    expect(clamped.maxPitchDown).toBe(MAX_CALIBRATION_BOUNDS.maxPitchDown);
    expect(clamped.maxYawSide).toBe(MAX_CALIBRATION_BOUNDS.maxYawSide);
    expect(clamped.maxIrisDown).toBeGreaterThanOrEqual(0.08);
  });
});
