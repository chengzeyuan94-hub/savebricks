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
  it("shows each reported cause together with a practical retake tip", () => {
    const advice = photoQualityAdvice({ ...clear, quality: "low",
      quality_reasons: ["small_studs", "low_resolution", "dense_pile", "dense_pile", "unknown"] });
    expect(advice).toBe("照片太小，分辨率太低。零件太小，看不清凸点。零件挤得太密。铺一张白纸或纯色布，把零件摊开一点再拍。");
  });
  it("handles a low flag without reasons", () => {
    expect(photoQualityAdvice({ ...clear, quality: "low" })).toContain("细节看不清");
  });
  it.each([null, "", "medium", { score: 0.2 }])("falls back to photo size for unfamiliar quality %j", quality => {
    const payload = JSON.parse(JSON.stringify({ ...clear, quality, quality_reasons: ["screenshot_metadata"] }));
    expect(photoQualityAdvice(payload)).toBeUndefined();
    expect(photoQualityAdvice(payload, { width: 1499, height: 900 })).toContain("照片太小");
  });
  it.each([null, false, { code: "dense_pile" }, "screenshot_metadata"])("ignores malformed reason lists %j", reasons => {
    const payload = JSON.parse(JSON.stringify({ ...clear, quality: "low", quality_reasons: reasons }));
    expect(photoQualityAdvice(payload)).toContain("细节看不清");
    expect(photoQualityAdvice(payload, { width: 1024, height: 706 })).toContain("照片太小");
  });
});
