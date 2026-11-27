// Procedural ground textures (canvas 2D, seeded, tileable). Each family returns a colour canvas,
// a grey bump canvas, the physical tile size in LDU and surface parameters.
import { Rng } from "./rng";

export interface Ground {
  family: string;
  params: Record<string, number | string>;
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement | null;
  tileLDU: number;        // world size of one texture tile
  roughness: number;
  bumpScale: number;
}

const N = 1024;

function canvas(n = N): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}

function hexRgb(h: string): [number, number, number] {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function rgbStr(r: number, g: number, b: number, a = 1): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
  return a >= 1 ? `rgb(${c(r)},${c(g)},${c(b)})` : `rgba(${c(r)},${c(g)},${c(b)},${a})`;
}
function hsl(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** Tileable value noise, `octaves` octaves starting at `cells` lattice cells per tile. */
export function valueNoise(rng: Rng, n: number, cells: number, octaves: number, persistence = 0.5): Float32Array {
  const out = new Float32Array(n * n);
  let amp = 1, tot = 0, c = cells;
  for (let o = 0; o < octaves; o++) {
    const lat = new Float32Array(c * c);
    for (let i = 0; i < lat.length; i++) lat[i] = rng.next() * 2 - 1;
    const s = c / n;
    for (let y = 0; y < n; y++) {
      const fy = y * s, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % c) * c, r1 = ((y0 + 1) % c) * c;
      for (let x = 0; x < n; x++) {
        const fx = x * s, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const c0 = x0 % c, c1 = (x0 + 1) % c;
        const a = lat[r0 + c0] + (lat[r0 + c1] - lat[r0 + c0]) * sx;
        const b = lat[r1 + c0] + (lat[r1 + c1] - lat[r1 + c0]) * sx;
        out[y * n + x] += amp * (a + (b - a) * sy);
      }
    }
    tot += amp;
    amp *= persistence;
    c *= 2;
    if (c > n) break;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function fillNoise(ctx: CanvasRenderingContext2D, base: [number, number, number], noise: Float32Array, amp: number, grain: number, rng: Rng) {
  const img = ctx.getImageData(0, 0, N, N);
  const d = img.data;
  for (let i = 0, p = 0; p < noise.length; p++, i += 4) {
    const f = 1 + noise[p] * amp + (rng.next() - 0.5) * grain;
    d[i] = base[0] * f; d[i + 1] = base[1] * f; d[i + 2] = base[2] * f; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function lumaCanvas(src: HTMLCanvasElement, blurPx = 0): HTMLCanvasElement {
  const [c, ctx] = canvas(src.width);
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  ctx.drawImage(src, 0, 0);
  ctx.filter = "none";
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = l;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Draw fn at (x, y) and at its wrapped copies so the tile stays seamless. */
function wrapDraw(x: number, y: number, r: number, fn: (x: number, y: number) => void) {
  for (const dx of [0, -N, N]) for (const dy of [0, -N, N]) {
    const xx = x + dx, yy = y + dy;
    if (xx > -r && xx < N + r && yy > -r && yy < N + r) fn(xx, yy);
  }
}

// ------------------------------------------------------------------ families

function plain(rng: Rng, colours: string[]): Ground {
  const hex = rng.pick(colours);
  const [c, ctx] = canvas();
  fillNoise(ctx, hexRgb(hex), valueNoise(rng, N, 4, 4), rng.range(0.02, 0.06), rng.range(0.01, 0.04), rng);
  return { family: "plain", params: { colour: hex }, color: c, bump: lumaCanvas(c, 1), tileLDU: rng.range(1500, 3000), roughness: rng.range(0.55, 0.9), bumpScale: 0.3 };
}

/** Terry towel loops. variant A (train): small round loops, grey palette. variant B (held-out):
 *  longer curly pile strokes, beige / brown-grey / blue-grey palette, larger mottling. */
function towel(rng: Rng, variant: "A" | "B"): Ground {
  const [c, ctx] = canvas();
  let base: [number, number, number];
  if (variant === "A") {
    const l = rng.range(0.33, 0.66), hue = rng.pick([30, 30, 210, 0, 40]);
    base = hsl(hue, rng.range(0.02, 0.1), l);
  } else {
    base = hsl(rng.pick([35, 25, 215, 200]), rng.range(0.1, 0.28), rng.range(0.38, 0.7));
  }
  const mott = valueNoise(rng, N, variant === "A" ? 8 : 4, 4, 0.55);
  fillNoise(ctx, base.map((v) => v * 0.78) as [number, number, number], mott, variant === "A" ? 0.1 : 0.16, 0.08, rng);
  const nLoops = variant === "A" ? rng.int(45000, 70000) : rng.int(16000, 26000);
  const loopR = variant === "A" ? rng.range(2.2, 3.6) : rng.range(3.5, 6);
  for (let i = 0; i < nLoops; i++) {
    const x = rng.next() * N, y = rng.next() * N;
    const m = mott[(Math.floor(y) % N) * N + (Math.floor(x) % N)];
    const f = 0.88 + rng.next() * 0.3 + m * 0.18;
    const col = rgbStr(base[0] * f, base[1] * f, base[2] * f, variant === "A" ? 0.6 : 0.75);
    const r = loopR * rng.range(0.6, 1.3);
    const a0 = rng.next() * Math.PI * 2;
    const lw = rng.range(0.9, 1.9);
    const ry = rng.range(0.5, 1), arc = Math.PI * rng.range(1.2, 2), jx = rng.range(-3, 3), jy = rng.range(-3, 3);
    wrapDraw(x, y, r * 2 + 4, (xx, yy) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      if (variant === "A") {
        ctx.ellipse(xx, yy, r, r * ry, a0, 0, arc);
      } else {
        const len = r * 2.2;
        ctx.moveTo(xx, yy);
        ctx.quadraticCurveTo(xx + Math.cos(a0) * len * 0.6 + jx, yy + Math.sin(a0) * len * 0.6 + jy, xx + Math.cos(a0 + 0.4) * len, yy + Math.sin(a0 + 0.4) * len);
      }
      ctx.stroke();
    });
  }
  return {
    family: variant === "A" ? "towelA" : "towelB",
    params: { base: rgbStr(...base), loops: nLoops, loop_px: +loopR.toFixed(2) },
    color: c, bump: lumaCanvas(c), tileLDU: variant === "A" ? rng.range(700, 1300) : rng.range(1100, 2000),
    roughness: rng.range(0.85, 1), bumpScale: rng.range(1.5, 3),
  };
}

function wood(rng: Rng): Ground {
  const [c, ctx] = canvas();
  const palettes: [number, number, number][][] = [
    [[196, 154, 108], [150, 104, 64]], [[214, 184, 140], [176, 136, 92]], [[120, 78, 48], [80, 48, 28]],
    [[170, 120, 80], [124, 82, 50]], [[226, 206, 176], [192, 164, 126]], [[150, 150, 146], [112, 110, 106]],
  ];
  const pal = rng.pick(palettes);
  const planks = rng.pick([2, 4, 4, 8]);
  const pw = N / planks;
  const warp = valueNoise(rng, N, 4, 3);
  const fine = valueNoise(rng, N, 128, 2);
  // grain: per-column streak profile (fine lines along the plank) bent by a low-frequency warp
  const streak = new Float32Array(N * 2);
  let acc = 0;
  for (let i = 0; i < streak.length; i++) { acc = acc * 0.82 + (rng.next() - 0.5); streak[i] = acc; }
  const img = ctx.getImageData(0, 0, N, N);
  const d = img.data;
  const freq = rng.range(0.05, 0.12);
  const tints = Array.from({ length: planks }, () => rng.range(0.9, 1.08));
  const shift = Array.from({ length: planks }, () => rng.int(0, N));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = Math.floor(x / pw);
    const xl = x - k * pw;
    const xw = xl + warp[y * N + x] * 40 + shift[k];
    const ring = 0.5 + 0.5 * Math.sin(xw * freq * 2 * Math.PI / 4);
    const st = streak[Math.floor(Math.abs(xw)) % streak.length];
    const t = Math.max(0, Math.min(1, ring * 0.55 + 0.5 + st * 0.35));
    const seam = xl < 1.5 ? 0.62 : 1;
    const f = tints[k] * seam * (1 + fine[y * N + x] * 0.05);
    const i = (y * N + x) * 4;
    for (let ch = 0; ch < 3; ch++) d[i + ch] = (pal[0][ch] * (1 - t) + pal[1][ch] * t) * f;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { family: "wood", params: { planks, light: rgbStr(...pal[0]) }, color: c, bump: lumaCanvas(c, 1), tileLDU: rng.range(900, 1800), roughness: rng.range(0.35, 0.7), bumpScale: 0.5 };
}

function weave(rng: Rng): Ground {
  const [c, ctx] = canvas();
  const bases: [number, number, number][] = [[200, 188, 165], [70, 90, 125], [130, 130, 128], [90, 105, 80], [170, 160, 150], [110, 70, 60]];
  const base = rng.pick(bases);
  const p = rng.pick([4, 4, 8, 8]);        // thread width px (tile is 1024 px; must divide N)
  const img = ctx.getImageData(0, 0, N, N);
  const d = img.data;
  const rows = new Float32Array(N / p), cols = new Float32Array(N / p);
  for (let i = 0; i < rows.length; i++) { rows[i] = rng.range(0.85, 1.12); cols[i] = rng.range(0.85, 1.12); }
  const mott = valueNoise(rng, N, 8, 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = Math.floor(x / p), cy = Math.floor(y / p);
    const over = (cx + cy) % 2 === 0;
    const u = (over ? x % p : y % p) / p;
    const shade = 0.75 + 0.35 * Math.sin(Math.PI * u);
    const f = shade * (over ? cols[cx] : rows[cy] * 0.95) * (1 + mott[y * N + x] * 0.08) * (1 + (rng.next() - 0.5) * 0.06);
    const i = (y * N + x) * 4;
    d[i] = base[0] * f; d[i + 1] = base[1] * f; d[i + 2] = base[2] * f; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { family: "weave", params: { base: rgbStr(...base), thread_px: p }, color: c, bump: lumaCanvas(c), tileLDU: rng.range(500, 1200), roughness: rng.range(0.8, 1), bumpScale: 1 };
}

function paper(rng: Rng): Ground {
  const [c, ctx] = canvas();
  const base: [number, number, number] = rng.chance(0.75) ? [rng.range(232, 248), rng.range(230, 246), rng.range(222, 240)] : [rng.range(170, 200), rng.range(135, 160), rng.range(95, 120)];
  fillNoise(ctx, base, valueNoise(rng, N, 16, 5, 0.6), 0.03, 0.03, rng);
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 2500; i++) {
    const x = rng.next() * N, y = rng.next() * N, a = rng.next() * Math.PI, l = rng.range(3, 12);
    ctx.strokeStyle = rng.chance(0.5) ? "#000" : "#fff";
    ctx.lineWidth = 0.6;
    wrapDraw(x, y, l + 2, (xx, yy) => { ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + Math.cos(a) * l, yy + Math.sin(a) * l); ctx.stroke(); });
  }
  ctx.globalAlpha = 1;
  return { family: "paper", params: { base: rgbStr(...base) }, color: c, bump: lumaCanvas(c), tileLDU: rng.range(1500, 3000), roughness: rng.range(0.7, 0.95), bumpScale: 0.4 };
}

/** Plastic storage bin bottom: smooth translucent-looking plastic with soft gradients and scuffs. */
function bin(rng: Rng): Ground {
  const [c, ctx] = canvas();
  const bases: [number, number, number][] = [[214, 216, 218], [190, 196, 204], [228, 228, 222], [160, 176, 190], [120, 130, 140], [200, 210, 225]];
  const base = rng.pick(bases);
  fillNoise(ctx, base, valueNoise(rng, N, 2, 3), 0.1, 0.015, rng);
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 400; i++) {
    const x = rng.next() * N, y = rng.next() * N, a = rng.next() * Math.PI, l = rng.range(6, 40);
    ctx.strokeStyle = rng.chance(0.6) ? "#fff" : "#555";
    ctx.lineWidth = rng.range(0.5, 1.2);
    wrapDraw(x, y, l + 2, (xx, yy) => { ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + Math.cos(a) * l, yy + Math.sin(a) * l); ctx.stroke(); });
  }
  ctx.globalAlpha = 1;
  return { family: "bin", params: { base: rgbStr(...base) }, color: c, bump: lumaCanvas(c, 2), tileLDU: rng.range(2000, 4000), roughness: rng.range(0.25, 0.5), bumpScale: 0.2 };
}

/** Carpet (held-out family): dense multi-colour tufts. */
function carpet(rng: Rng): Ground {
  const [c, ctx] = canvas();
  const hue = rng.range(0, 360);
  const base = hsl(hue, rng.range(0.04, 0.3), rng.range(0.3, 0.6));
  const alt = hsl((hue + rng.range(-40, 40) + 360) % 360, rng.range(0.03, 0.25), rng.range(0.25, 0.7));
  fillNoise(ctx, base.map((v) => v * 0.7) as [number, number, number], valueNoise(rng, N, 16, 3), 0.15, 0.2, rng);
  const n = rng.int(60000, 90000);
  for (let i = 0; i < n; i++) {
    const x = rng.next() * N, y = rng.next() * N;
    const src = rng.chance(0.75) ? base : alt;
    const f = rng.range(0.7, 1.3);
    ctx.fillStyle = rgbStr(src[0] * f, src[1] * f, src[2] * f);
    const r = rng.range(0.8, 2);
    wrapDraw(x, y, r + 1, (xx, yy) => { ctx.beginPath(); ctx.arc(xx, yy, r, 0, Math.PI * 2); ctx.fill(); });
  }
  return { family: "carpet", params: { base: rgbStr(...base), alt: rgbStr(...alt), tufts: n }, color: c, bump: lumaCanvas(c), tileLDU: rng.range(1600, 3000), roughness: 1, bumpScale: rng.range(1.5, 3) };
}

export function makeGround(rng: Rng, family: string, plainColours: string[]): Ground {
  switch (family) {
    case "plain": return plain(rng, plainColours);
    case "towelA": return towel(rng, "A");
    case "towelB": return towel(rng, "B");
    case "wood": return wood(rng);
    case "weave": return weave(rng);
    case "paper": return paper(rng);
    case "bin": return bin(rng);
    case "carpet": return carpet(rng);
  }
  throw new Error("unknown background family " + family);
}
