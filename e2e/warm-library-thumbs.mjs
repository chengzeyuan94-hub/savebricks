// Regenerate cold target-picker images from the same scene used for runtime recommendations.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const web = fileURLToPath(new URL("../web/public/thumbnails/", import.meta.url));
const browser = await chromium.launch({ channel:"chrome" });
try {
  const page = await browser.newPage();
  await page.goto(process.argv[2] || "http://127.0.0.1:5273");
  const list = await page.evaluate(async () => {
    const { loadCatalog } = await import("/src/catalog.ts");
    const { loadLibrary } = await import("/src/engine.ts");
    const { THUMB_STYLE } = await import("/src/three/thumb-cache.ts");
    await loadCatalog();
    return { style:THUMB_STYLE, ids:(await loadLibrary()).models.map(m => m.id) };
  });
  const dir = path.join(web,list.style);
  await mkdir(dir,{recursive:true});
  for (const id of list.ids) {
    const { key, image } = await page.evaluate(async id => {
      const { loadLibrary, renderPlacements } = await import("/src/engine.ts");
      const { modelThumb } = await import("/src/three/thumbs.ts");
      const { libraryKey } = await import("/src/three/thumb-cache.ts");
      const model = (await loadLibrary()).models.find(m => m.id === id);
      const key = libraryKey(model);
      return { key, image:await modelThumb(key,renderPlacements(model)) };
    },id);
    if (!image.startsWith("data:image/webp;base64,")) throw Error("Renderer did not return WebP: " + id);
    await writeFile(path.join(dir,key + ".webp"),Buffer.from(image.split(",")[1],"base64"));
  }
  console.log(list.ids.length + " library thumbnails rendered in one WebGL context.");
} finally { await browser.close(); }
