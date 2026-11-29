import type { Detection, Recognition } from "./types";
import { catalog } from "./catalog";
import { PhotoDecodeError } from "./photo-quality";
import { mockMode } from "./demo-mode";
import { GatewayError, recognitionMode, recognizeViaGateway, type GatewayOptions } from "./recognition-gateway";
export { isMock, mockMode } from "./demo-mode";
export { PhotoDecodeError };

export const API_BASE: string = (import.meta.env.VITE_API as string | undefined) ?? (typeof location === "undefined" ? "http://localhost:8273" : `${location.protocol}//${location.hostname}:8273`);
export const TIMEOUT_MS = 120_000;

// recorded responses of the real recogniser, loaded lazily and only in mock mode
const FIXTURES = import.meta.glob("../../evidence/real/recognize-0[1-3]-r1.json", { import: "default" });

export class RecognizeError extends Error {
  constructor(public kind: "offline" | "timeout" | "server" | "aborted", message: string, public detail?: string,
    /** Gateway only: the task cannot continue, so a retry uploads the photo again. */
    public resubmit = true) {
    super(message);
  }
}

export interface RecognizeOptions extends GatewayOptions {}

/** Decode on the device. WebKit's image element may accept HEIC when its bitmap decoder cannot. */
async function decodePhoto(blob: Blob) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Try the platform's other native decoder before asking the user for another format.
    }
  }
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = reject;
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    const heic = /image\/hei[cf]/i.test(blob.type) || (blob instanceof File && /\.hei[cf]$/i.test(blob.name));
    throw new PhotoDecodeError(heic ? "这台设备打不开 HEIC 照片。请从相册导出 JPEG，或用相机重拍。" : "这张照片打不开，换一张试试");
  }
}

/** Keep the uploaded JPEG and its dimensions in the same orientation as the on-screen photo. */
export async function prepareImage(src: Blob, maxSide = 2048): Promise<{ blob: Blob; width: number; height: number }> {
  const photo = await decodePhoto(src);
  try {
    const scale = Math.min(1, maxSide / Math.max(photo.width, photo.height));
    const width = Math.max(1, Math.round(photo.width * scale));
    const height = Math.max(1, Math.round(photo.height * scale));
    // Preserve bundled samples. User files are re-encoded with orientation applied and EXIF removed.
    if (scale === 1 && src.type === "image/jpeg" && !(src instanceof File)) return { blob: src, width, height };
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("照片处理失败，换一张试试");
    context.drawImage(photo.source, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      result => result ? resolve(result) : reject(new Error("照片转换失败，请换一张试试")), "image/jpeg", 0.9,
    ));
    return { blob, width, height };
  } finally {
    photo.release();
  }
}

export async function recognize(image: Blob, size: { width: number; height: number }, signal: AbortSignal, options: RecognizeOptions = {}): Promise<Recognition> {
  const mode = mockMode();
  const fx = mode?.match(/^real(0[1-3])$/);
  if (fx) {
    const load = FIXTURES[`../../evidence/real/recognize-${fx[1]}-r1.json`];
    if (!load) throw new RecognizeError("server", "找不到示例识别结果");
    await new Promise((r) => setTimeout(r, 600));
    return (await load()) as Recognition;
  }
  if (mode !== null) return mockRecognize(size, signal);
  if (recognitionMode() === "gateway") {
    try {
      const result = await recognizeViaGateway(image, size, signal, options);
      if (!result || !Array.isArray(result.detections)) throw new RecognizeError("server", "识别服务返回的数据看不懂，请再试一次");
      return result;
    } catch (e) {
      if (e instanceof GatewayError) throw new RecognizeError(e.kind, e.message, e.detail, e.resubmit);
      throw e;
    }
  }
  const fd = new FormData();
  fd.append("image", image, "photo.jpg");
  const ctl = new AbortController();
  const onAbort = () => ctl.abort("user");
  signal.addEventListener("abort", onAbort);
  const timer = setTimeout(() => ctl.abort("timeout"), TIMEOUT_MS);
  try {
    const r = await fetch(`${API_BASE}/recognize`, { method: "POST", body: fd, signal: ctl.signal });
    if (!r.ok) throw new RecognizeError("server", `识别服务出错了（${r.status}），请再试一次`);
    const j = (await r.json()) as Recognition;
    if (!j || !Array.isArray(j.detections)) throw new RecognizeError("server", "识别服务返回的数据看不懂，请再试一次");
    return j;
  } catch (e) {
    if (e instanceof RecognizeError) throw e;
    if (ctl.signal.aborted) {
      if (ctl.signal.reason === "timeout") throw new RecognizeError("timeout", "识别超过两分钟了", "可以稍后重试，会重新发送同一张照片。");
      throw new RecognizeError("aborted", "已取消");
    }
    const endpoint = new URL(`${API_BASE}/recognize`, location.href);
    throw new RecognizeError("offline", "连不上识别服务", `连接地址：${endpoint.host}${endpoint.pathname}。电脑和手机要在同一个 Wi-Fi，电脑上的服务要开着。`);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

// ---------------------------------------------------------------------------------------------
// ?mock=1 only: deterministic fake detections so the UI can be exercised without the API.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

async function mockRecognize(size: { width: number; height: number }, signal: AbortSignal): Promise<Recognition> {
  await new Promise<void>((res, rej) => {
    const t = setTimeout(res, 1800);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      rej(new RecognizeError("aborted", "已取消"));
    });
  });
  const rand = rng(size.width * 31 + size.height);
  const cat = catalog();
  const common = ["3001", "3003", "3004", "3005", "3020", "3022", "3023", "3010", "3039", "3069", "3024", "3710", "3040", "3062", "3068"];
  const pool = common.filter((p) => cat.partById.has(p));
  const parts = pool.length ? pool : cat.parts.slice(0, 12).map((p) => p.id);
  const colours = [4, 14, 1, 15, 0, 2, 71, 25].filter((c) => cat.colourByCode.has(c));
  const dets: Detection[] = [];
  const cols = 7, rows = 7;
  let n = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (rand() < 0.15) continue;
      const cx = ((c + 0.5 + (rand() - 0.5) * 0.5) / cols) * size.width;
      const cy = ((r + 0.5 + (rand() - 0.5) * 0.5) / rows) * size.height;
      const w = (0.05 + rand() * 0.05) * size.width, h = (0.035 + rand() * 0.04) * size.height;
      const a = rand() * Math.PI;
      const pts: [number, number][] = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [
        Math.round(cx + x * Math.cos(a) - y * Math.sin(a)),
        Math.round(cy + x * Math.sin(a) + y * Math.cos(a)),
      ]);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const other = rand() < 0.08;
      const part = other ? "other" : parts[Math.floor(rand() * Math.min(parts.length, 9))];
      const colour = colours[Math.floor(rand() * colours.length)];
      const uncertain = !other && rand() < 0.15;
      const alt = parts.filter((p) => p !== part).slice(0, 3);
      const conf = uncertain ? 0.35 + rand() * 0.15 : 0.7 + rand() * 0.28;
      dets.push({
        id: `d${n++}`,
        bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)],
        polygon: pts,
        part,
        colour,
        colour_candidates: [{ colour, score: 0.9 }, { colour: colours[(colours.indexOf(colour) + 1) % colours.length], score: 0.4 }],
        candidates: other ? [] : [{ part, score: conf }, ...alt.map((p, i) => ({ part: p, score: conf * (0.8 - i * 0.15) }))],
        confidence: conf,
        uncertain,
      });
    }
  return { image: size, detections: dets, crowded: size.width === 1024 && size.height === 682, version: "mock" };
}
