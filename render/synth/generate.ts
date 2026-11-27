// Synthetic data driver: starts Vite (127.0.0.1:8330 by default) + headless Chrome, renders a set
// with render/synth/scene.html and writes it under data/synth/<set>/.
//
//   npx tsx render/synth/generate.ts --set refs --per-part 160 --per-other 48 --seed 1
//   npx tsx render/synth/generate.ts --set train-spread --count 300 --seed 1000
//   npx tsx render/synth/generate.ts --set train-crowded --count 300 --seed 200000
//   npx tsx render/synth/generate.ts --set test-spread --count 40 --seed 900000
//   npx tsx render/synth/generate.ts --set test-crowded --count 30 --seed 950000
// options: --start N (resume from image N), --pages P (parallel pages, default 2), --port, --verify K
//   (writes evidence/synth/mask-alignment-<set>.json for the first images), --no-ready
import { createServer } from "vite";
import { chromium, type Page } from "playwright";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { SPLITS, type Split } from "./split";
import { Rng } from "./rng";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : def;
}
const setName = arg("set");
if (!setName) { console.error("--set required"); process.exit(2); }
const seed = Number(arg("seed", "1"));
const count = Number(arg("count", "0"));
const start = Number(arg("start", "0"));
const pages = Number(arg("pages", "2"));
const port = Number(arg("port", "8330"));
const verify = Number(arg("verify", "0"));
const outDir = join(root, "data", "synth", setName);

// ------------------------------------------------------------------ PNG (exact bytes, no colour management)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function png(w: number, h: number, ch: 3 | 4, px: Buffer): Buffer {
  const raw = Buffer.alloc((w * ch + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * ch + 1)] = 0; px.copy(raw, y * (w * ch + 1) + 1, y * w * ch, (y + 1) * w * ch); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = ch === 3 ? 2 : 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}

// ------------------------------------------------------------------ browser
async function openPages(n: number) {
  const server = await createServer({
    root, configFile: false, logLevel: "warn",
    // no HMR / file watching: editing sources must never reload a page in the middle of a run
    server: { port, strictPort: true, host: "127.0.0.1", hmr: false, watch: null },
    optimizeDeps: { entries: ["render/synth/scene.html"] },
  });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist"] });
  const list: Page[] = [];
  for (let i = 0; i < n; i++) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 1100 } });
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.error(`[page${i}]`, m.text()); });
    page.on("pageerror", (e) => console.error(`[page${i}] error`, e));
    await page.goto(`http://127.0.0.1:${port}/render/synth/scene.html`);
    await page.waitForFunction(() => (window as any).__ready, null, { timeout: 120000 });
    await page.evaluate(() => (window as any).synth.init());
    list.push(page);
  }
  return { server, browser, pages: list };
}

async function pool<T>(pagesList: Page[], items: T[], fn: (page: Page, item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(pagesList.map(async (p) => { while (next < items.length) { const it = items[next++]; await fn(p, it); } }));
}

const pad = (n: number, w = 6) => String(n).padStart(w, "0");

function setInfo(kind: string, split: Split, subset: string | null, extra: Record<string, unknown>) {
  const sd = SPLITS[split];
  return {
    set: setName, kind, split, subset, ...extra,
    split_definition: {
      note: "refs and train-* draw only from the 'train' definition; test-* only from 'test'. Families, plain colours, light colour-temperature bands, light intensity ranges and seed ranges are disjoint (render/synth/split.ts, README.md).",
      backgrounds: sd.backgrounds, background_weights: sd.backgroundWeights, plain_colours: sd.plainColours,
      cct_k: sd.cctK, key_intensity: sd.keyIntensity, env_intensity: sd.envIntensity, exposure: sd.exposure, seed_range: sd.seeds,
    },
    format: kind === "refs"
      ? "crops/<part>/<n:06d>.png (224x224 RGBA, RGB = render on background, A = part mask), crops/other/<ldraw id>-<n:05d>.png; index.jsonl {file,part,colour,pose,yaw,tilt}"
      : "img/<n:06d>.jpg, inst/<n:06d>.png (RGB id = R + 256G + 65536B, 0 = background), meta/<n:06d>.json",
    generator: "render/synth/generate.ts + scene.ts (three.js, headless Chrome)",
    created: new Date().toISOString(),
  };
}

// ------------------------------------------------------------------ photo sets
async function photoSet() {
  const m = setName!.match(/^(train|test)-(spread|crowded)$/);
  if (!m) throw new Error("set must be refs | train-spread | train-crowded | test-spread | test-crowded");
  const split = m[1] as Split, subset = m[2] as "spread" | "crowded";
  const [lo, hi] = SPLITS[split].seeds;
  if (seed + start < lo || seed + count - 1 > hi) throw new Error(`seeds ${seed}..${seed + count - 1} outside the ${split} range ${lo}..${hi}`);
  for (const d of ["img", "inst", "meta"]) mkdirSync(join(outDir, d), { recursive: true });
  writeFileSync(join(outDir, "set.json"), JSON.stringify(setInfo("photos", split, subset, { count, seed_base: seed, seed_rule: "image n uses seed = seed_base + n" }), null, 1));
  const { server, browser, pages: pl } = await openPages(pages);
  const t0 = Date.now();
  let done = 0, instTotal = 0;
  const verifyOut: unknown[] = [];
  try {
    const idx = Array.from({ length: count - start }, (_, i) => start + i);
    await pool(pl, idx, async (page, n) => {
      const o = { seed: seed + n, subset, split, verify: n - start < 3 ? verify : 0, noAO: process.argv.includes("--no-ao") };
      const r: any = await page.evaluate((o) => (window as any).synth.photo(o), o);
      const W = r.meta.width, H = r.meta.height;
      writeFileSync(join(outDir, "img", pad(n) + ".jpg"), Buffer.from(r.jpg, "base64"));
      writeFileSync(join(outDir, "inst", pad(n) + ".png"), png(W, H, 3, Buffer.from(r.inst, "base64")));
      writeFileSync(join(outDir, "meta", pad(n) + ".json"), JSON.stringify(r.meta));
      if (r.verify?.length) verifyOut.push({ image: n, instances: r.verify });
      done++; instTotal += r.meta.instances.length;
      if (done % 10 === 0 || done === idx.length) {
        const min = (Date.now() - t0) / 60000;
        console.log(`${setName} ${done}/${idx.length}  ${(done / min).toFixed(1)} img/min  last: ${r.meta.instances.length} inst, ${r.timing.batches} batches, ${Math.round(r.timing.total_ms)} ms`);
      }
    });
  } finally { await browser.close(); await server.close(); }
  const min = (Date.now() - t0) / 60000;
  const stats = { set: setName, images: count - start, minutes: +min.toFixed(2), images_per_min: +((count - start) / min).toFixed(1), instances: instTotal, pages };
  console.log(JSON.stringify(stats));
  appendFileSync(join(root, "data", "synth", "throughput.jsonl"), JSON.stringify({ ...stats, at: new Date().toISOString() }) + "\n");
  if (verify && verifyOut.length) {
    mkdirSync(join(root, "evidence", "synth"), { recursive: true });
    writeFileSync(join(root, "evidence", "synth", `mask-alignment-${setName}.json`), JSON.stringify(verifyOut, null, 1));
  }
  if (!process.argv.includes("--no-ready")) writeFileSync(join(root, "data", "synth", `READY-${setName}`), new Date().toISOString() + "\n");
}

// ------------------------------------------------------------------ refs
async function refsSet() {
  const perPart = Number(arg("per-part", "160")), perOther = Number(arg("per-other", "48"));
  const cols = Number(arg("cols", "8")), tile = 224;
  const [lo, hi] = SPLITS.train.seeds;
  if (seed < lo || seed > hi - 100000) throw new Error("refs seed must be inside the train seed range");
  const parts = JSON.parse(readFileSync(join(root, "catalog", "parts.json"), "utf8")).parts.map((p: any) => p.id) as string[];
  const catColours = JSON.parse(readFileSync(join(root, "catalog", "colours.json"), "utf8")).colours.map((c: any) => c.code) as number[];
  const dIdx = JSON.parse(readFileSync(join(root, "render", "synth", "distractors", "index.json"), "utf8")).parts as Record<string, any>;
  const rng = new Rng(seed);
  const POSES = ["up", "up", "up", "down", "down", "side", "side", "side"] as const;
  type Item = { part: string; colour: number; pose: string; yaw: number; tilt: number; file: string; key: string };
  const items: Item[] = [];
  for (const p of parts) for (let k = 0; k < perPart; k++) {
    items.push({ part: p, key: p, colour: rng.pick(catColours), pose: POSES[k % 8], yaw: +((k % 24) * 15 + rng.range(0, 15)).toFixed(1), tilt: +rng.range(0, 30).toFixed(1), file: `crops/${p}/${pad(k)}.png` });
  }
  const EXTRA = [47, 43, 36, 28, 378, 272, 484, 26, 330, 308, 84, 191, 226, 321, 379, 30, 80, 135, 10, 85];
  for (const [id, info] of Object.entries(dIdx)) for (let k = 0; k < perOther; k++) {
    const hint = info.colours;
    const colour = hint === "any" ? (rng.chance(0.65) ? rng.pick(catColours) : rng.pick(EXTRA)) : rng.pick(hint as number[]);
    items.push({ part: "other:" + id, key: "other:" + id, colour, pose: POSES[k % 8], yaw: +((k % 24) * 15 + rng.range(0, 15)).toFixed(1), tilt: +rng.range(0, 30).toFixed(1), file: `crops/other/${id}-${pad(k, 5)}.png` });
  }
  for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
  const per = cols * cols;
  const frames: { f: number; items: Item[] }[] = [];
  for (let i = 0; i < items.length; i += per) frames.push({ f: frames.length, items: items.slice(i, i + per) });
  if (existsSync(join(outDir, "index.jsonl"))) rmSync(join(outDir, "index.jsonl"));
  mkdirSync(join(outDir, "crops", "other"), { recursive: true });
  for (const p of parts) mkdirSync(join(outDir, "crops", p), { recursive: true });
  writeFileSync(join(outDir, "set.json"), JSON.stringify(setInfo("refs", "train", null, {
    crops: items.length, per_part: perPart, per_other: perOther, seed_base: seed, seed_rule: "frame f (64 crops) uses seed = seed_base + f",
    poses: "up 3/8, down 2/8, side 3/8 (side = on a long or short side, rotated 90 deg about X or Z)", yaws: "24 bins of 15 deg, uniform within the bin",
    tilt_deg: [0, 30], light_presets: 4, degrade: "35% of crops are downscaled to 28-110 px and upscaled back (simulates small objects in photos)",
  }), null, 1));
  const { server, browser, pages: pl } = await openPages(pages);
  const t0 = Date.now();
  let done = 0;
  const lines: string[] = [];
  try {
    await pool(pl, frames, async (page, fr) => {
      const o = { seed: seed + fr.f, items: fr.items.map(({ part, colour, pose, yaw, tilt }) => ({ part, colour, pose, yaw, tilt })), cols, tile, degrade: 0.35 };
      const r: any = await page.evaluate((o) => (window as any).synth.refs(o), o);
      r.crops.forEach((c: any, k: number) => {
        const it = fr.items[k];
        writeFileSync(join(outDir, it.file), png(tile, tile, 4, Buffer.from(c.rgba, "base64")));
        lines.push(JSON.stringify({ file: it.file, part: it.key, colour: it.colour, pose: it.pose, yaw: it.yaw, tilt: it.tilt }));
      });
      done += fr.items.length;
      if (fr.f % 10 === 0) console.log(`refs ${done}/${items.length}  ${(done / ((Date.now() - t0) / 60000)).toFixed(0)} crops/min`);
    });
  } finally { await browser.close(); await server.close(); }
  lines.sort();
  writeFileSync(join(outDir, "index.jsonl"), lines.join("\n") + "\n");
  const min = (Date.now() - t0) / 60000;
  const stats = { set: "refs", crops: items.length, minutes: +min.toFixed(2), crops_per_min: +(items.length / min).toFixed(0), pages };
  console.log(JSON.stringify(stats));
  appendFileSync(join(root, "data", "synth", "throughput.jsonl"), JSON.stringify({ ...stats, at: new Date().toISOString() }) + "\n");
  if (!process.argv.includes("--no-ready")) writeFileSync(join(root, "data", "synth", "READY-refs"), new Date().toISOString() + "\n");
}

(setName === "refs" ? refsSet() : photoSet()).catch((e) => { console.error(e); process.exit(1); });
