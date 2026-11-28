// Use "baseline" for v10-U2, "after" for v10-U3, or "before" for the original continuous-renderer baseline.
import assert from "node:assert/strict";
import { uiEvidenceDir } from "./ui-browser.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const [phase = "after", dist = "web/dist"] = process.argv.slice(2);
assert(["before", "baseline", "after"].includes(phase));
const dir = uiEvidenceDir;
await mkdir(dir, { recursive: true });
const server = await preview({
  configFile: false, root: path.resolve("web"), logLevel: "error",
  build: { outDir: path.resolve(dist) },
  preview: { host: "127.0.0.1", port: Number(process.env.RENDER_PORT || 5594), strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome", args: [
  "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-rasterization",
] });
try {
  const recognition = JSON.parse(await readFile("evidence/real/recognize-01-r1.json", "utf8"));
  const catalogue = JSON.parse(await readFile("web/public/library/index.json", "utf8"));
  const duck = catalogue.models.find(m => m.id === "duck-small");
  const model = { ...duck, steps: duck.placements };
  const target = recognition.detections.find(det => det.id === "d134");
  assert.equal(model.steps[0][0].part, target.part);
  const assignment = model.steps.map(row => row.map(p => p.colour));
  assignment[0][0] = target.colour;
  const match = {
    modelId: model.id, adaptive: false, buildable: true, missing: [], missingCount: 0,
    nearlyBuildable: false, assignment, assigned: model.steps.map(row => row.map(() => true)),
    exactColourShare: 8 / 9, inventoryShare: 1, pieces: 9, score: 1,
  };
  const plan = { key: "f:duck-small", model, match, step: 0,
    detFor: model.steps.map((row, i) => row.map(() => i === 0 ? target.id : null)),
  };
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "zh-CN",
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const realRequests = [];
  await page.route("**/recognize", route => { realRequests.push(route.request().url()); return route.abort(); });
  await page.addInitScript(() => {
    const metrics = window.measureViewer = {
      detail: { clear: 0, framesWithDraws: 0, draws: 0 },
      build: { clear: 0, framesWithDraws: 0, draws: 0 },
      done: { clear: 0, framesWithDraws: 0, draws: 0 },
      focusCommits: 0, viewBoxChanges: 0,
    };
    const drawn = new WeakSet();
    for (const method of ["clear", "drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
      const proto = WebGL2RenderingContext.prototype;
      const original = proto[method];
      proto[method] = function (...args) {
        const id = this.canvas.parentElement?.dataset.testid;
        const counter = { "detail-viewer": metrics.detail, "build-viewer": metrics.build, "done-viewer": metrics.done }[id];
        if (counter) {
          if (method === "clear") {
            counter.clear++;
            drawn.delete(this);
          } else {
            counter.draws++;
            if (!drawn.has(this)) { drawn.add(this); counter.framesWithDraws++; }
          }
        }
        return original.apply(this, args);
      };
    }
    // React's production DevTools commit hook. The function directly owning
    // .kit-find-stage is FocusPhoto; unrelated commits retain its hook-list identity.
    let previousHooks;
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true, inject: () => 1, onCommitFiberUnmount() {},
      onCommitFiberRoot(_renderer, root) {
        const stage = document.querySelector(".kit-find-stage");
        if (!stage) { previousHooks = undefined; return; }
        const visit = (fiber, parent) => {
          if (fiber.stateNode === stage) return parent;
          for (let child = fiber.child; child; child = child.sibling) {
            const match = visit(child, fiber);
            if (match) return match;
          }
        };
        const focus = visit(root.current, null);
        if (focus && focus.memoizedState !== previousHooks) {
          metrics.focusCommits++;
          previousHooks = focus.memoizedState;
        }
      },
    };
    const mutations = new MutationObserver(records => {
      metrics.viewBoxChanges += records.filter(r => r.target.dataset.testid === "find-zoom").length;
    });
    mutations.observe(document, { subtree: true, attributes: true, attributeFilter: ["viewBox"] });
  });
  const url = "http://127.0.0.1:" + server.httpServer.address().port + "/?mock=real01";
  await page.goto(url);
  await page.getByTestId("take-photo").waitFor();
  // Restore an actual assembly plan and bundled sample JPEG via normal persistence;
  // this isolates the renderer and avoids a network call to any recognizer.
  await page.evaluate(async ({ plan, recognition }) => {
    const photo = await (await fetch("/samples/01.jpg")).arrayBuffer();
    await new Promise((resolve, reject) => {
      const request = indexedDB.open("pinsha", 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put({ type: "image/jpeg", bytes: photo }, "photo");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    localStorage.setItem("pinsha-state-v1", JSON.stringify({ screen: "detail", selected: plan, plan, recognition }));
  }, { plan, recognition });
  await page.reload();
  const counts = (field) => page.evaluate(field => structuredClone(window.measureViewer[field]), field);
  const delta = (first, last) => Object.fromEntries(Object.keys(first).map(k => [k, last[k] - first[k]]));
  const sample = async (field, action) => {
    const first = await counts(field);
    await action();
    return delta(first, await counts(field));
  };
  const windowMs = ms => () => page.waitForTimeout(ms);
  await page.waitForFunction(() => window.measureViewer.detail.draws > 0);
  await page.waitForTimeout(500);
  const idle = await sample("detail", windowMs(1000));
  const viewport = await page.getByTestId("detail-viewer").boundingBox();
  const drag = await sample("detail", async () => {
    const x = viewport.x + viewport.width * .3, y = viewport.y + viewport.height * .5;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(x + i * 4, y + i * 1.5);
      await page.waitForTimeout(15);
    }
    await page.mouse.up();
  });
  const damping = await sample("detail", windowMs(200));
  await page.waitForTimeout(3400);
  const settled = await sample("detail", windowMs(1000));
  if (phase === "after") await page.screenshot({ path: path.join(dir, "detail-idle.png"), scale: "css" });
  await page.getByTestId("start-build").click();
  await page.waitForFunction(() => window.measureViewer.build.draws > 0);
  await page.waitForTimeout(750);
  const pulse = await sample("build", windowMs(200));
  await page.waitForTimeout(2300);
  const buildIdle = await sample("build", windowMs(1000));
  const step = await page.getByTestId("progress").textContent();
  await page.getByTestId("step-part").first().click();
  const zoom = page.getByTestId("find-zoom");
  await zoom.waitFor();
  await page.waitForTimeout(650);
  const focusMountAndZoomCommits = await counts("focusCommits");
  const focusZoomViewBoxChanges = await counts("viewBoxChanges");
  const covered = await sample("build", windowMs(250));
  const camera = () => zoom.evaluate(async el => {
    // Chrome may coalesce touch moves until the next frame.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return el.getAttribute("viewBox").split(" ").map(Number);
  });
  const firstBox = await camera();
  if (phase === "after") await page.screenshot({ path: path.join(dir, "find-closeup.png"), scale: "css" });
  const stage = await zoom.boundingBox();
  const x = Math.round(stage.x + stage.width / 2), y = Math.round(stage.y + stage.height / 2);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const point = (x, y, id) => ({ x, y, id, radiusX: 6, radiusY: 6 });
  await touch("touchStart", [point(x, y, 1)]);
  for (let i = 1; i <= 8; i++) await touch("touchMove", [point(x + 4 * i, y + 2 * i, 1)]);
  const panBox = await camera();
  await touch("touchEnd", []);
  await touch("touchStart", [point(x - 28, y, 1), point(x + 28, y, 2)]);
  for (let i = 1; i <= 8; i++) await touch("touchMove", [point(x - 28 - 3 * i, y, 1), point(x + 28 + 3 * i, y, 2)]);
  const pinchBox = await camera();
  await touch("touchEnd", []);
  await page.waitForTimeout(100);
  const gestureCommits = await counts("focusCommits") - focusMountAndZoomCommits;
  assert(panBox[0] < firstBox[0] && panBox[1] < firstBox[1], "one contact pans the photo");
  assert(pinchBox[2] < panBox[2] * .85, "two simultaneous contacts zoom into the photo");
  assert.deepEqual(await camera(), pinchBox, "React's end-of-gesture sync preserves the viewport");
  assert.equal(await page.getByTestId("progress").textContent(), step, "pinching the photo does not turn the underlying page");
  assert(drag.framesWithDraws > 1 && damping.framesWithDraws > 0 && pulse.framesWithDraws > 0);
  assert(focusMountAndZoomCommits >= 1 && focusZoomViewBoxChanges >= 4);
  const motion = {};
  if (phase === "after") {
    assert.equal(idle.clear + idle.draws + settled.clear + settled.draws, 0);
    assert.equal(covered.draws, 0);
    assert(focusMountAndZoomCommits <= 2 && gestureCommits <= 2,
      `FocusPhoto commits: mount/zoom ${focusMountAndZoomCommits}, pan and pinch ${gestureCommits}`);
    assert.equal(buildIdle.clear + buildIdle.draws, 0, "build sleeps after the step highlight settles");
    await page.getByTestId("sheet-close").click();
    await zoom.waitFor({ state: "detached" });
    motion.afterFind200ms = await sample("build", windowMs(200));
    assert(motion.afterFind200ms.framesWithDraws > 1, "closing photo find replays the highlight");
    await page.waitForTimeout(2700);
    motion.afterFindIdle1s = await sample("build", windowMs(1000));
    assert.equal(motion.afterFindIdle1s.clear + motion.afterFindIdle1s.draws, 0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(300);
    motion.reducedHighlight250ms = await sample("build", windowMs(250));
    assert.equal(motion.reducedHighlight250ms.clear + motion.reducedHighlight250ms.draws, 0);
    for (const _step of model.steps) await page.getByTestId("next-step").click();
    await page.waitForFunction(() => window.measureViewer.done.draws > 0);
    await page.waitForTimeout(250);
    motion.reducedFinished250ms = await sample("done", windowMs(250));
    assert.equal(motion.reducedFinished250ms.clear + motion.reducedFinished250ms.draws, 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    motion.autoRotate250ms = await sample("done", windowMs(250));
    assert(motion.autoRotate250ms.framesWithDraws > 1, "completed model resumes rotation when motion is enabled");
  } else if (phase === "baseline") {
    assert.equal(idle.clear + settled.draws, 0);
    assert(buildIdle.clear > 10 && buildIdle.draws > 10, "U2 keeps drawing its highlighted step");
    assert(focusMountAndZoomCommits <= 2 && gestureCommits <= 2);
  } else {
    assert(idle.clear > 10 && settled.clear > 10 && focusMountAndZoomCommits > 3);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(realRequests, []);
  const result = { phase, browser: browser.version(), viewport: "390x844", renderer: "ANGLE SwiftShader", fixture: "duck-small / recorded 01.jpg d134",
    idle1s: idle, drag, dampingFirst200ms: damping, settled1s: settled, highlight200ms: pulse, buildIdle1s: buildIdle, covered250ms: covered,
    focusMountAndZoomCommits, focusZoomViewBoxChanges, gestureCommits, firstBox, panBox, pinchBox, ...motion, realRequests };
  await writeFile(path.join(dir, "viewer-" + phase + ".json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
  await server.close();
}
