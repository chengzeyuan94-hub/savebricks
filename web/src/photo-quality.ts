import type { Recognition } from "./types";

export class PhotoDecodeError extends Error {}

/** The prepared photo is capped at 2048px, so its long side stays below 1500 only if the input was small. */
export function photoQualityAdvice(rec?: Recognition, selectedSize?: { width: number; height: number }) {
  if (!rec) return;
  const size = selectedSize ?? rec.photos?.at(-1) ?? rec.image;
  const small = Math.max(size.width, size.height) < 1500;
  if (!small && rec.quality !== "low") return;
  const reasons = rec.quality === "low" && Array.isArray(rec.quality_reasons) ? rec.quality_reasons : [];
  if (reasons.includes("screenshot_metadata")) return "截图里的零件看不清。请用相机直接拍。";
  if (small || reasons.includes("low_resolution")) return "照片太小，零件看不清。请用相机拍，别用截图或网图。";
  if (reasons.includes("small_studs")) return "照片里的零件太小。请靠近些，让凸点看得清。";
  if (reasons.includes("dense_pile")) return "零件挤得太密。请摊开一些，分几次拍。";
  return "照片里的零件细节看不清。请在亮处靠近些拍。";
}
