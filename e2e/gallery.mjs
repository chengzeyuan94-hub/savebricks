// Renders every fixed library model (designer colours) with the app's own thumbnail renderer
// into one contact sheet: evidence/web/library-gallery.png. Dev server on :5273 must run.
import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const page = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await page.goto("http://127.0.0.1:5273/");
const n = await page.evaluate(async () => {
  const cat = await import("/src/catalog.ts");
  const eng = await import("/src/engine.ts");
  const th = await import("/src/three/thumbs.ts");
  await cat.loadCatalog();
  const lib = await eng.loadLibrary();
  const cells = [];
  for (const m of lib.models) {
    const url = await th.modelThumb("gallery:" + m.id, eng.renderPlacements(m));
    cells.push(`<figure><img src="${url}"><figcaption>${m.name}<br><small>${m.id} · ${eng.pieceCount(m)} 块</small></figcaption></figure>`);
  }
  document.body.innerHTML = `<style>body{margin:0;background:#fff8e7;font:14px sans-serif}main{display:grid;grid-template-columns:repeat(8,1fr);gap:6px;padding:8px}figure{margin:0;background:#fff;border-radius:10px;text-align:center;padding:4px}img{width:100%}</style><main>${cells.join("")}</main>`;
  return lib.models.length;
});
await page.waitForTimeout(500);
await page.screenshot({ path: "evidence/web/library-gallery.png", fullPage: true });
console.log("models rendered:", n);
await b.close();
