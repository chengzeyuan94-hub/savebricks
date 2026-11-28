// node e2e/detail-entry.mjs <U4 production build> <frozen U3 production build>
// --smoke runs one A/B pair per viewport. --policy-only just checks the idle guards and recovery.
// --preloaded-baseline compares two releases that both preload. Add --viewport=chromium:390
// to repeat five matched pairs at one size without changing the original four-viewport regression.
// --webkit-first runs the same complete matrix beginning with the iPhone timing check.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { webkit } from "playwright";
import { launchBrowser, serveBuild } from "./ui-browser.mjs";

const [currentDir, beforeDir] = process.argv.slice(2);
assert(currentDir && beforeDir, "Pass both production directories");
const smoke = process.argv.includes("--smoke");
const onlyPolicy = process.argv.includes("--policy-only");
const preloadedBaseline = process.argv.includes("--preloaded-baseline");
const selectedViewport = process.argv.find(arg => arg.startsWith("--viewport="))?.slice("--viewport=".length);
const baselineVersion = preloadedBaseline ? "u4" : "u3";
const currentVersion = preloadedBaseline ? "u5" : "u4";
const out = path.resolve(process.env.UI_EVIDENCE_DIR ?? "evidence/ui/v10-u4");
const trials = smoke ? 1 : 5;
const dwellMs = 2400;
const profile = { latencyMs: 150, bytesPerSecond: 200000, tickMs: 10 };
const stock = JSON.parse(await readFile("web/public/library/index.json", "utf8")).models
  .find(m => m.id === "house-small").partsList.map(({part, colour, count}) => ({part, colour, count}));
const planKey = "f:house-small";

// The same shared downlink for WebKit and Chromium, with no browser-specific intercepts.
// Responses contend for the aggregate byte budget, including gzip JS and thumbnail/mesh bytes.
function fourGLink() {
  const active = new Set();
  let timer;
  function tick() {
    const share = Math.floor(profile.bytesPerSecond * profile.tickMs / 1000 / active.size);
    for (const row of active) {
      if (!row.res.destroyed) {
        const next = Math.min(row.pos + share, row.data.length);
        row.res.write(row.data.subarray(row.pos, next));
        row.pos = next;
        if (next < row.data.length) continue;
        row.res.end();
      }
      active.delete(row);
    }
    if (!active.size) { clearInterval(timer); timer = undefined; }
  }
  return (res, headers, data) => setTimeout(() => {
    if (res.destroyed) return;
    res.writeHead(200, headers);
    active.add({res, data, pos: 0});
    timer ??= setInterval(tick, profile.tickMs);
  }, profile.latencyMs);
}

function probe({ stock, screen, planKey }) {
  localStorage.setItem("pinsha-state-v1", JSON.stringify({screen, consented:true, added:stock, edits:{},
    works:[], consumedDetections:[], consumedAdded:[]}));
  performance.setResourceTimingBufferSize(2000);
  const result = window.detailProbe = { glCanvases: 0 };
  const contexts = new WeakSet();
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(...args) {
    const ctx = getContext.apply(this, args);
    if (ctx && /^webgl/.test(args[0]) && !contexts.has(this)) {
      contexts.add(this);
      result.glCanvases++;
    }
    return ctx;
  };
  const findModules = () => performance.getEntriesByType("resource")
    .filter(e => /\/(Viewer3D|meshes)-[^/]+\.js$/.test(e.name) && e.responseEnd)
    .map(e => ({ file:new URL(e.name).pathname.split("/").pop(), gzipBytes:e.encodedBodySize,
      startMs:Math.round(e.startTime), endMs:Math.round(e.responseEnd) }));
  document.addEventListener("click", event => {
    if (event.target.closest?.('[data-plan="' + planKey + '"]')) {
      result.click = performance.now();
      result.modulesBeforeClick = findModules();
      result.glBeforeClick = result.glCanvases;
    }
  }, true);
  const proto = WebGL2RenderingContext.prototype;
  for (const method of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]) {
    const draw = proto[method];
    proto[method] = function(...args) {
      const value = draw.apply(this, args);
      if (!result.draw && result.click && this.canvas.parentElement?.dataset.testid === "detail-viewer" &&
          args[0] === this.TRIANGLES && args[method.startsWith("drawArrays") ? 2 : 1] > 0) {
        result.draw = performance.now();
        // Captures the first presentation opportunity after the full model has drawn.
        requestAnimationFrame(() => { result.frame = performance.now(); result.modules = findModules(); });
      }
      return value;
    };
  }
}
const shapes = [["chromium",390,844], ["chromium",375,667], ["chromium",1280,800], ["webkit",375,667]];
const requestedShapes = selectedViewport ? shapes.filter(([browser,width]) => browser + ":" + width === selectedViewport) : shapes;
assert(requestedShapes.length && (!selectedViewport || preloadedBaseline), "Viewport selection is for a matched preloaded comparison");
if (process.argv.includes("--webkit-first")) requestedShapes.sort(([a],[b]) => Number(b === "webkit") - Number(a === "webkit"));
async function inspectIdlePolicy(browser) {
  const site = await serveBuild(currentDir);
  const result = {};
  try {
    for (const scenario of ["emptyResult", "leaveBeforeIdle"]) {
      const page = await browser.newPage({viewport:{width:375,height:667},isMobile:true,hasTouch:true});
      try {
        const heavy = [];
        page.on("request", r => {
          if (/\/(Viewer3D|meshes|thumbs)-[^/]+\.js$/.test(r.url())) heavy.push(r.url());
        });
        await page.addInitScript(({scenario,stock}) => {
          localStorage.setItem("pinsha-state-v1", JSON.stringify({
            screen:"results",added:scenario==="emptyResult"?[]:stock,works:[],edits:{},consumedAdded:[],consumedDetections:[],
            recognition:{image:{width:32,height:32},detections:[],crowded:false},
          }));
          if (scenario === "leaveBeforeIdle") {
            const held = window.heldIdles = new Map();
            let sequence = 0;
            window.requestIdleCallback = fn => { held.set(++sequence,fn);return sequence; };
            window.cancelIdleCallback = id => held.delete(id);
          }
        },{scenario,stock});
        await page.goto(site.url + "/?mock=1#results");
        if (scenario === "emptyResult") {
          await page.getByText("这张照片没有认出零件",{exact:true}).waitFor();
          await page.waitForTimeout(dwellMs);
          assert.equal(await page.getByTestId("plan-card").count(),0);
        } else {
          await page.getByTestId("plan-card").first().waitFor();
          await page.waitForFunction(()=>window.heldIdles.size>0);
          await page.getByTestId("back").click();
          await page.getByTestId("take-photo").waitFor();
          assert.equal(await page.evaluate(()=>window.heldIdles.size),0);
        }
        assert.deepEqual(heavy,[]);
        result[scenario] = { heavyRequests:heavy };
      } finally { await page.close(); }
    }
    // No rejected speculative promise is stored in React.lazy. Restoring the network
    // before the user's tap must allow Detail to load the previously unavailable chunk.
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    try {
      let offline = true, unavailable = 0, retried = 0;
      await page.addInitScript(probe, {stock,screen:"results",planKey});
      await page.route(/\/meshes-[^/]+\.js$/, async route => {
        if (offline) {
          unavailable++;
          await route.fulfill({status:503,body:"temporarily unavailable"});
        } else {
          retried++;
          await route.continue();
        }
      });
      await page.goto(site.url + "/?mock=1#results");
      const card = page.locator('[data-plan="' + planKey + '"]');
      await card.waitFor();
      await page.waitForTimeout(dwellMs);
      assert.ok(unavailable > 0);
      offline = false;
      await card.click();
      await page.waitForFunction(()=>window.detailProbe.frame > 0);
      assert.ok(retried > 0);
      result.recoveredMeshImport = { transientFailures:unavailable, requestsAfterRecovery:retried, drewModel:true };
    } finally { await page.close(); }
  } finally { site.close(); }
  return result;
}
const browsers = { chromium: await launchBrowser() };
let after, before;
const data = [];
try {
  await mkdir(out, {recursive:true});
  const policy = await inspectIdlePolicy(browsers.chromium);
  if (!smoke) await writeFile(path.join(out,"detail-idle-policy.json"),JSON.stringify(policy,null,2)+"\n");
  if (!onlyPolicy) {
    before = await serveBuild(beforeDir, fourGLink());
    after = await serveBuild(currentDir, fourGLink());
    browsers.webkit = await webkit.launch();
    async function measure(engine, w, h, version, trial, screen) {
      const server = version === baselineVersion ? before : after;
      const context = await browsers[engine].newContext({viewport:{width:w,height:h}, isMobile:w<600, hasTouch:w<600, locale:"zh-CN"});
      try {
        const page = await context.newPage();
        const errors = [], real = [];
        page.on("pageerror", error => errors.push(error.message));
        await context.route("**/recognize", route => { real.push(route.request().url()); return route.abort(); });
        await page.addInitScript(probe, {stock,screen,planKey});
        await page.goto(server.url + "/?mock=1#" + screen, {waitUntil:"commit"});
        const card = page.locator('[data-plan="' + planKey + '"]');
        await card.scrollIntoViewIfNeeded();
        assert.equal(await page.getByTestId("plan-card").first().getAttribute("data-plan"),planKey);
        const arrival = await page.evaluate(() => performance.now());
        await page.waitForTimeout(dwellMs);
        await card.click();
        await page.waitForFunction(() => window.detailProbe.frame > 0);
        const r = await page.evaluate(() => window.detailProbe);
        assert.deepEqual(errors, []); assert.deepEqual(real, []);
        const names = new Set(r.modulesBeforeClick.map(x => x.file.split("-")[0]));
        if (version === currentVersion || preloadedBaseline) assert.deepEqual(names, new Set(["Viewer3D","meshes"]),
          JSON.stringify({engine, width:w, version, trial, clickMs:Math.round(r.click), byFirstFrame:r.modules}));
        else assert(!names.has("Viewer3D"));
        // This fixed drawing uses a published thumbnail and needs no offscreen renderer.
        assert.equal(r.glBeforeClick,0);
        const metric = {engine, width:w, height:h, screen, version, trial, dwellMs:Math.round(r.click-arrival),
          clickToDrawMs:Math.round(r.draw-r.click), clickToModelFrameMs:Math.round(r.frame-r.click), glBeforeClick:r.glBeforeClick,
          beforeClick:r.modulesBeforeClick, byFirstFrame:r.modules};
        if (preloadedBaseline) {
          metric.afterClickResources = await page.evaluate(() => {
            const {click, frame} = window.detailProbe;
            return performance.getEntriesByType("resource").filter(entry => entry.startTime >= click && entry.startTime <= frame)
              .map(entry => ({file:new URL(entry.name).pathname.split("/").pop(), gzipBytes:entry.encodedBodySize,
                startMs:Math.round(entry.startTime-click), endMs:Math.round(entry.responseEnd-click)}));
          });
        }
        assert.equal(new Set(r.modules.map(x=>x.file.split("-")[0])).size,2);
        if (!smoke && version === currentVersion && trial === 1) {
          await page.screenshot({path:path.join(out,"detail-" + engine + "-" + w + ".png"), scale:"css"});
        }
        console.log(JSON.stringify(metric));return metric;
      } finally { await context.close(); }
    }
    const medians = [];
    for (const [engine,w,h] of requestedShapes) {
      // Both routes share the same effect; timing stays comparable within each viewport.
      const screen = w === 1280 ? "plans" : "results";
      for (let i=1; i<=trials; i++) {
        for (const version of i%2 ? [baselineVersion,currentVersion] : [currentVersion,baselineVersion]) {
          data.push(await measure(engine,w,h,version,i,screen));
        }
      }
      const median = version => {
        const times = data.filter(r=>r.version===version && r.engine===engine && r.width===w)
          .map(r=>r.clickToModelFrameMs).sort((a,b)=>a-b);
        return times[Math.floor(times.length / 2)];
      };
      const row = {engine,width:w,height:h,screen,beforeMs:median(baselineVersion),afterMs:median(currentVersion)};
      medians.push(row);
    }
    if (!smoke) await writeFile(path.join(out,"detail-entry.json"), JSON.stringify({planKey, stock, dwellMs,
      trialsPerVersion:trials, profile, endpoint:"first animation frame after a nonempty triangle draw in Detail",
      medians, measurements:data},null,2)+"\n");
    console.log("Medians",medians);
    // Write all observations even if a timing assertion fails.
    if (!smoke) for (const row of medians) {
      assert(preloadedBaseline ? row.afterMs <= row.beforeMs : row.afterMs < row.beforeMs, JSON.stringify(row));
    }
  }
} finally {
  await browsers.chromium.close(); await browsers.webkit?.close();before?.close();after?.close();
}
