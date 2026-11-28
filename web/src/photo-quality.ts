import type { Recognition } from "./types";

export class PhotoDecodeError extends Error {}

export const photoTakingTip = "铺一张白纸或纯色布，把零件摊开一点再拍。";

/** The prepared photo is capped at 2048px, so its long side stays below 1500 only if the input was small. */
export function photoQualityAdvice(rec?: Recognition, selectedSize?: { width: number; height: number }) {
  if (!rec) return;
  const size = selectedSize ?? rec.photos?.at(-1) ?? rec.image;
  const small = Math.max(size.width, size.height) < 1500;
  if (!small && rec.quality !== "low") return;
  const reasons = rec.quality === "low" && Array.isArray(rec.quality_reasons) ? rec.quality_reasons : [];
  const details = [];
  if (reasons.includes("screenshot_metadata")) details.push("截图里的零件看不清，请用相机直接拍");
  if (reasons.includes("low_resolution") || (small && !details.length)) details.push("照片太小，分辨率太低");
  if (reasons.includes("small_studs")) details.push("零件太小，看不清凸点");
  if (reasons.includes("dense_pile")) details.push("零件挤得太密");
  if (!details.length) details.push("照片里的零件细节看不清");
  return details.join("。") + "。" + photoTakingTip;
}
