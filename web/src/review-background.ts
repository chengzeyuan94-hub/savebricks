// A review routing heuristic. Similar colours go to a person for an individual decision.
import type { Detection } from "./types";

type Frame = { width: number; height: number };
type Pixels = Frame & { data: Uint8ClampedArray };
type Sample = { y: number; cb: number; cr: number };
type PixelBounds = [left: number, top: number, right: number, bottom: number];

function sample(r: number, g: number, b: number): Sample {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  return { y, cb: (b - y) * 0.564, cr: (r - y) * 0.713 };
}

// Compare luminance separately so a shadow on the same surface can still match.
// These are fixed, conservative 8-bit colour tolerances, independent of any replay.
function similar(a: Sample, b: Sample) {
  return Math.abs(a.y - b.y) <= 48 && (a.cb - b.cb) ** 2 + (a.cr - b.cr) ** 2 <= 24 ** 2;
}

/** Compare a darker mask pixel with a lit surface under shadow and reflected light. */
function sameMaterial(pixel: Sample, surface: Sample) {
  if (surface.y < 16 || pixel.y >= surface.y * 0.8) return false;
  const scale = pixel.y / surface.y;
  const surfaceChroma = surface.cb ** 2 + surface.cr ** 2;
  const chromaError = (pixel.cb - scale * surface.cb) ** 2 + (pixel.cr - scale * surface.cr) ** 2;
  if (surfaceChroma >= (0.18 * surface.y) ** 2 && chromaError <= (8 + pixel.y * 0.10) ** 2) return true;

  // Pale reflected light dilutes the lit surface's chroma. Deep shadows can
  // preserve its hue even when their relative saturation no longer matches.
  const pixelChroma = pixel.cb ** 2 + pixel.cr ** 2;
  const hueDot = pixel.cb * surface.cb + pixel.cr * surface.cr;
  return pixel.y <= 48 && scale < 0.5 && Math.min(pixelChroma, surfaceChroma) >= 4 ** 2 &&
    hueDot > 0 && hueDot ** 2 >= 0.70 * pixelChroma * surfaceChroma;
}

function sampleAt(pixels: Pixels, x: number, y: number) {
  const i = (y * pixels.width + x) * 4;
  return sample(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]);
}

function bounds(pixels: Frame, frame: Frame, [x, y, w, h]: Detection["bbox"]): PixelBounds {
  return [
    Math.max(0, Math.floor((x * pixels.width) / frame.width)),
    Math.max(0, Math.floor((y * pixels.height) / frame.height)),
    Math.min(pixels.width, Math.ceil(((x + w) * pixels.width) / frame.width)),
    Math.min(pixels.height, Math.ceil(((y + h) * pixels.height) / frame.height)),
  ];
}

/** Estimate the dominant colour in unoccupied pixels, not the average of a multicoloured pile. */
function surface(pixels: Pixels, occupied: Uint8Array, [x0, y0, x1, y1]: PixelBounds): Sample | undefined {
  const step = Math.max(1, Math.ceil(Math.max(x1 - x0, y1 - y0) / 96));
  const bins = new Map<number, Sample & { count: number }>();
  let peak: (Sample & { count: number }) | undefined;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      if (occupied[y * pixels.width + x] || pixels.data[(y * pixels.width + x) * 4 + 3] < 240) continue;
      const c = sampleAt(pixels, x, y);
      const key = ((c.y >> 5) * 16 + ((c.cb + 128) >> 4)) * 16 + ((c.cr + 128) >> 4);
      let bin = bins.get(key);
      if (!bin) {
        bin = { count: 0, y: 0, cb: 0, cr: 0 };
        bins.set(key, bin);
      }
      bin.count++;
      bin.y += c.y;
      bin.cb += c.cb;
      bin.cr += c.cr;
      if (!peak || bin.count > peak.count) peak = bin;
    }
  }
  if (!peak || peak.count < 5) return;
  return { y: peak.y / peak.count, cb: peak.cb / peak.count, cr: peak.cr / peak.count };
}

function contains(polygon: Detection["polygon"], x: number, y: number) {
  let inside = false;
  for (let a = 0, b = polygon.length - 1; a < polygon.length; b = a++) {
    const [ax, ay] = polygon[a],
      [bx, by] = polygon[b];
    const crossesY = (ay > y) !== (by > y);
    if (crossesY && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function distinctDetections(
  pixels: Pixels,
  frame: Frame,
  detections: Detection[],
  colourHex: (code: number) => string | undefined,
): Set<string> {
  const distinct = new Set<string>();
  if (!frame.width || !frame.height || !pixels.width || !pixels.height) return distinct;
  const occupied = new Uint8Array(pixels.width * pixels.height);
  for (const d of detections) {
    const [x0, y0, x1, y1] = bounds(pixels, frame, d.bbox);
    for (let y = y0; y < y1 && x0 < x1; y++) occupied.fill(1, y * pixels.width + x0, y * pixels.width + x1);
  }
  const global = surface(pixels, occupied, [0, 0, pixels.width, pixels.height]);
  for (const d of detections) {
    if (d.background_risk === true || !d.uncertain) continue;
    const [x, y, w, h] = d.bbox;
    if (!(w > 0 && h > 0)) continue;
    const local = surface(pixels, occupied, bounds(pixels, frame, [x - w * 0.6, y - h * 0.6, 2.2 * w, 2.2 * h]));
    const surfaces = [global, local].filter((c): c is Sample => !!c);
    if (!surfaces.length) continue;
    const matchesSurface = (c: Sample) => surfaces.some((background) => similar(c, background));
    const hex = colourHex(d.colour);
    if (hex && /^#[\da-f]{6}$/i.test(hex)) {
      const rgb = parseInt(hex.slice(1), 16);
      if (matchesSurface(sample(rgb >> 16, (rgb >> 8) & 255, rgb & 255))) continue;
    }
    const [x0, y0, x1, y1] = bounds(pixels, frame, d.bbox);
    const step = Math.max(1, Math.ceil(Math.min(x1 - x0, y1 - y0) / 28));
    let total = 0,
      matching = 0;
    for (let py = y0; py < y1; py += step) {
      for (let px = x0; px < x1; px += step) {
        if (
          d.polygon?.length >= 3 &&
          !contains(
            d.polygon,
            ((px + 0.5) * frame.width) / pixels.width,
            ((py + 0.5) * frame.height) / pixels.height,
          )
        )
          continue;
        if (pixels.data[4 * (py * pixels.width + px) + 3] < 240) continue;
        total++;
        const observed = sampleAt(pixels, px, py);
        if (surfaces.some(background => similar(observed, background) || sameMaterial(observed, background))) {
          matching++;
        }
      }
    }
    if (total >= 4 && matching * 2 < total) distinct.add(d.id);
  }
  return distinct;
}
