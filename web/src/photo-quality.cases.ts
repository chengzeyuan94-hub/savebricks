import { describe, expect, it } from "vitest";
import { photoQualityAdvice } from "./photo-quality";
import type { Recognition } from "./types";

const clear: Recognition = { image: { width: 1500, height: 900 }, detections: [], crowded: false };

describe("photo quality advice", () => {
  it("compares the selected long side strictly below 1500 in either orientation", () => {
    expect(photoQualityAdvice(clear)).toBeUndefined();
    expect(photoQualityAdvice({ ...clear, quality: "ok" }, { width: 900, height: 1499 })).toContain("照片太小");
    expect(photoQualityAdvice({ ...clear, image: { width: 1024, height: 706 } }, { width: 2048, height: 1412 })).toBeUndefined();
    expect(photoQualityAdvice(undefined, { width: 400, height: 300 })).toBeUndefined();
  });
  it("supports old recordings and uses the latest exposure in a photo set", () => {
    expect(photoQualityAdvice({ ...clear, image: { width: 706, height: 1024 } })).toContain("照片太小");
    expect(photoQualityAdvice({ ...clear, photos: [{ id: "a", width: 2048, height: 1600 }, { id: "b", width: 800, height: 1200 }] })).toContain("照片太小");
  });
  it.each([["screenshot_metadata", "截图"], ["small_studs", "凸点"], ["dense_pile", "太密"],
    ["low_resolution", "照片太小"], ["future_reason", "细节看不清"]])("explains low quality for %s without a size warning", (reason, words) => {
    expect(photoQualityAdvice({ ...clear, quality: "low", quality_reasons: [reason] })).toContain(words);
    expect(photoQualityAdvice({ ...clear, quality: "ok", quality_reasons: [reason] })).toBeUndefined();
  });
  it("handles a low flag without reasons", () => {
    expect(photoQualityAdvice({ ...clear, quality: "low" })).toContain("细节看不清");
  });
});
