// Replay the actual target-review functions against archived responses in a local Chromium.
// Only module/catalogue bytes are written to the snapshot. Images stay in browser memory.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";

const { values } = parseArgs({
  options: {
    phase: { type: "string" },
    snapshot: { type: "string" },
    home: { type: "string" },
    selected: { type: "string" },
    output: { type: "string" },
  },
});
if (
  !["before", "after"].includes(values.phase) || !values.snapshot || !values.home || !values.output ||
  (values.phase === "after" && !values.selected)
) {
  throw Error(
    "Pass --phase before|after --snapshot DIR --home DIR --output FILE (and --selected DIR for after)",
  );
}
const before = values.phase === "before";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const json = async (file) => JSON.parse(await readFile(file, "utf8"));
const urls = new Map();
const hashes = {};
const files = {
  "/src/review-background": "web/src/review-background.ts",
  "/src/uncertain": "web/src/uncertain.ts",
  "/src/catalog": "web/src/catalog.ts",
  "/core/types": "core/types.ts",
  "/src/screens/use-batch-contrast": "web/src/screens/use-batch-contrast.ts",
  "/catalog/parts.json": "web/public/catalog/parts.json",
  "/catalog/colours.json": "web/public/catalog/colours.json",
};
for (const [url, source] of Object.entries(files)) {
  const frozen = path.join(values.snapshot, source);
  if (before) {
    await mkdir(path.dirname(frozen), { recursive: true });
    await writeFile(frozen, await readFile(source), { flag: "wx" });
  }
  const body = await readFile(frozen);
  hashes[source] = sha(body);
  if (source.endsWith(".json")) {
    urls.set(url, ["application/json", body]);
  } else {
    // Expose the actual private inspect() callback so its exact image-decode, aspect
    // check, 640 px canvas and distinctDetections path run together in the browser.
    let ts = body.toString();
    if (url.endsWith("use-batch-contrast")) ts += "\nexport { inspect as inspectArchivedPhoto };";
    const js = stripTypeScriptTypes(ts, { mode: "transform" }).replaceAll("import.meta.env.BASE_URL", '"/"');
    urls.set(url, ["application/javascript", js]);
  }
}
urls.set("/src/state", [
  "application/javascript",
  "export function getPhotoUrl(id) { return id === 'original' ? globalThis.archivePhoto : undefined; }",
]);
// The React hook itself is not mounted. Its inspect() callback has no React dependency.
urls.set("/react", ["application/javascript", "export const useEffect=()=>{}, useState=()=>{};"]);
urls.set("/", [
  "text/html",
  '<!doctype html><script type="importmap">{"imports":{"@core/types":"/core/types","react":"/react"}}</script>',
]);
const home = await json("evidence/recog-background/home-floor-labels.json");
const fits = await json("evidence/recog-background/floor-baseline-reconstruction.json");
const photos = [
  {
    name: "xhs",
    image: ".tmp/xhs/pile.jpg",
    old: ".tmp/xhs/pile.json",
    groups: fits.all_possible_sets.map((r, i) => ({ name: "fit-" + (i + 1), ids: r.floor_ids })),
  },
  ...home.photos.map((h) => ({
    name: h.photo,
    image: path.join(values.home, h.photo + ".png"),
    old: path.join(values.home, h.photo + ".base.json"),
    groups: [{ name: "labelled-floor", ids: h.floorIds }],
    size: { width: h.uploadSize[0], height: h.uploadSize[1] },
  })),
];

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  // Intercept all requests. No asset server or external network access is needed.
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    const response = u.origin === "http://archive.invalid" && urls.get(u.pathname);
    if (!response) return route.abort();
    return route.fulfill({ status: 200, contentType: response[0], body: response[1] });
  });
  await page.goto("http://archive.invalid/");
  const result = { phase: values.phase, chromium: browser.version(), sourceSha256: hashes, scenes: [] };
  for (const photo of photos) {
    const old = await json(photo.old);
    const response = before ? old : await json(path.join(values.selected, photo.name + ".candidate.json"));
    const frame = response.image ?? old.image ?? photo.size;
    const source = "data:image/" + (photo.image.endsWith(".png") ? "png" : "jpeg") + ";base64," +
      (await readFile(photo.image)).toString("base64");
    const pts = (d) => JSON.stringify([d.bbox, d.polygon]);
    const oldById = new Map(old.detections.map((d) => [d.id, pts(d)]));
    const idByPoly = new Map(old.detections.map((d) => [pts(d), d.id]));
    const archiveIds = new Map();
    for (const d of response.detections) {
      const key = pts(d);
      const id = oldById.get(d.id) === key ? d.id : idByPoly.get(key);
      if (!id) throw Error("Could not identify a candidate polygon in the original response");
      archiveIds.set(d.id, id);
    }
    if (new Set(archiveIds.values()).size !== response.detections.length) {
      throw Error("Nonunique archived polygons");
    }
    const scores = await page.evaluate(async ({ source, frame, detections }) => {
      const { loadCatalog } = await import("/src/catalog");
      const { canBatchReview, canBatchWithPhoto } = await import("/src/uncertain");
      const { inspectArchivedPhoto } = await import("/src/screens/use-batch-contrast");
      await loadCatalog();
      globalThis.archivePhoto = source;
      const distinct = await inspectArchivedPhoto({ image: frame, detections });
      const api = [], prePhoto = [], photo = [];
      for (const d of detections) {
        const first = d.candidates?.[0];
        if (
          !d.uncertain || !first || first.part === "other" || !Number.isFinite(first.score) ||
          first.score < .05
        ) continue;
        api.push(d.id);
        // Upper bound over possible targets: offer the same part/colour as the detector.
        const item = {
          detection: { det: d, part: d.part, colour: d.colour },
          choice: { part: first.part, colour: d.colour },
        };
        if (canBatchReview(item)) prePhoto.push(d.id);
        if (canBatchWithPhoto(item, distinct)) photo.push(d.id);
      }
      globalThis.archivePhoto = undefined;
      return { api, prePhoto, photo };
    }, { source, frame, detections: response.detections });
    const ids = (list) => new Set(list.map((id) => archiveIds.get(id)));
    const present = new Set(archiveIds.values()),
      api = ids(scores.api),
      pre = ids(scores.prePhoto),
      ui = ids(scores.photo);
    result.scenes.push({
      name: photo.name,
      frame,
      all: { returned: present.size, api: api.size, prePhoto: pre.size, web: ui.size },
      groups: photo.groups.map((g) => ({
        name: g.name,
        original: g.ids.length,
        returned: g.ids.filter((id) => present.has(id)),
        api: g.ids.filter((id) => api.has(id)),
        prePhoto: g.ids.filter((id) => pre.has(id)),
        web: g.ids.filter((id) => ui.has(id)),
      })),
    });
  }
  await writeFile(values.output, JSON.stringify(result, null, 2) + "\n");
} finally {
  await browser.close();
}
