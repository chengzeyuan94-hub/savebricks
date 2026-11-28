// Serve a local build, then run WEB_URL=http://127.0.0.1:5576 node e2e/touch-motion.mjs.
import assert from "node:assert/strict";
import { uiEvidenceDir } from "./ui-browser.mjs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const url = new URL(process.env.WEB_URL || "http://127.0.0.1:5576");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && !["5273", "8273"].includes(url.port));
const out = uiEvidenceDir;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: [
  "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-rasterization",
] });
const model = JSON.parse(await readFile("web/public/library/index.json", "utf8")).models.find(m => m.id === "duck-small");
const stock = model.partsList.map(({ part, colour, count }) => ({ part, colour, count }));
const report = {};
const wait = (page, selector) => page.locator(selector).first().waitFor();

async function cssAudit(page, root) {
  const files = (await readdir(root, { recursive: true })).filter(f => f.endsWith(".css")).sort();
  const sources = await Promise.all(files.map(async file => [file, await readFile(path.join(root, file), "utf8")]));
  return page.evaluate(styles => {
    const layout = /^(inset($|-)|top$|left$|right$|bottom$|(min-|max-)?(width|height|block-size|inline-size)$|grid-template-|margin|padding|gap$|flex-basis$)/;
    const keyframes = [], layoutProperties = [];
    for (const [file, text] of styles) {
      const css = new CSSStyleSheet();
      css.replaceSync(text.replace(/^\s*@import[^;]+;/gm, ""));
      function walk(rules) {
        for (const rule of rules) {
          if (rule instanceof CSSKeyframesRule) {
            const properties = [...new Set([...rule.cssRules].flatMap(frame => [...frame.style]))];
            keyframes.push({ file, name: rule.name, properties });
            for (const p of properties.filter(p => layout.test(p))) layoutProperties.push(file + " " + rule.name + " " + p);
          } else if (rule.style) {
            const transition = rule.style.transitionProperty || "";
            for (const p of transition.split(",").map(s => s.trim()).filter(p => layout.test(p) || p === "all"))
              layoutProperties.push(file + " " + rule.selectorText + " " + p);
          }
          if (!(rule instanceof CSSKeyframesRule) && rule.cssRules) walk(rule.cssRules);
        }
      }
      walk(css.cssRules);
    }
    return { files: styles.length, keyframes, layoutProperties };
  }, sources);
}

async function exercise(reducedMotion) {
  const reduced = reducedMotion === "reduce";
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    isMobile: true, hasTouch: true, locale: "zh-CN", reducedMotion });
  const externalRequests = [], errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(/^https?:\/\//, route => {
    if (new URL(route.request().url()).origin !== url.origin) {
      externalRequests.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  const id = name => page.getByTestId(name);
  const shot = name => page.screenshot({ path: path.join(out, "motion-" + name + ".png") });
  const data = { controls: {} };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  async function press(label, selector) {
    const locator = page.locator(selector).first();
    await locator.waitFor();
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["active"] });
    await page.waitForTimeout(150);
    const observed = await locator.evaluate(el => {
      const css = getComputedStyle(el);
      return { transform: css.transform, properties: css.transitionProperty, duration: css.transitionDuration };
    });
    if (reduced) { assert.equal(observed.transform, "none", label); assert.equal(observed.duration, "0s"); }
    else {
      assert.notEqual(observed.transform, "none", label);
      assert.match(observed.properties, /transform/, label);
      assert.ok(observed.duration.split(",").map(parseFloat).every(s => s >= .09 && s <= .14), label);
    }
    data.controls[label] = observed;
    await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
  }
  async function seed(patch) {
    // A seeded fixture starts a fresh history entry, as a new visit would.
    await page.goto("about:blank");
    await page.addInitScript(state => localStorage.setItem("pinsha-state-v1", JSON.stringify({
      consented: true, added: [], works: [], edits: {}, consumedAdded: [], consumedDetections: [], ...state,
    })), patch);
    await page.goto(new URL("/?mock=1", url).href);
  }
  try {
    await page.goto(new URL("/?mock=1", url).href);
    await id("take-photo").waitFor();
    if (!reduced) {
      report.css = await cssAudit(page, "web/src");
      assert.deepEqual(report.css.layoutProperties, []);
      if (process.env.MOTION_BASELINE_SRC) report.baselineCss = await cssAudit(page, process.env.MOTION_BASELINE_SRC);
    }
    await press("homeTile", ".entry-tiles button");
    await press("settingsIcon", ".entry-icon-button");
    await press("tab", ".main-nav button");
    await id("entry-toy").click();
    await press("targetCard", ".entry-model-card");
    await press("filter", ".entry-groups button");
    await id("back").click();
    await id("sample-1").click();
    await wait(page, ".entry-scan-beam");
    data.scan = await page.locator(".entry-scan-beam").evaluate(el => getComputedStyle(el).animationName);
    assert.equal(data.scan, reduced ? "none" : "entry-scan");
    const eye = { id: "eye", part: "6141", colour: 0, uncertain: true, confidence: .45,
      bbox: [4, 4, 12, 12], polygon: [], candidates: [{ part: "6141", score: .45 }], colour_candidates: [{ colour: 0, score: .6 }] };
    await seed({ screen: "results", target: { category: "toy", planId: model.id },
      added: stock.map(row => ({ ...row, count: row.count - (row.part === eye.part ? 1 : 0) })),
      recognition: { image: { width: 32, height: 32 }, crowded: false, detections: [eye], timings: {} } });
    await id("target-result").waitFor();
    await press("recommendationCard", ".rv-plan-card");
    const toggle = page.locator(".rv-missing-toggle");
    for (const open of [true, false, true]) {
      const result = await toggle.evaluate((el, open) => {
        if ((el.getAttribute("aria-expanded") === "true") !== open) el.click();
        const panel = document.querySelector(".rv-missing-panel");
        return { expanded: el.getAttribute("aria-expanded"), animations: panel.getAnimations().length,
          followingAnimations: document.querySelector(".rv-target-following").getAnimations().length };
      }, open);
      (data.disclosure ??= []).push(result);
      assert.equal(result.expanded, String(open));
      assert.equal(result.animations, reduced ? 0 : 1);
      assert.equal(result.followingAnimations, reduced ? 0 : 1);
      await page.locator(".rv-missing-panel").waitFor({ state: open ? "visible" : "hidden", timeout: 3000 });
    }
    if (!reduced) {
      await page.locator(".rv-target-following").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      await shot("shortage");
    }
    await id("target-action").click();
    await press("singleCandidate", ".review-option");
    await id("target-candidate").first().click();
    await id("target-action").filter({hasText: "开始拼"}).waitFor();
    await id("target-action").click();
    await id("start-build").click();
    await press("buildBack", ".kit-back");
    for (const direction of ["forward", "back", "forward"]) {
      await id(direction === "back" ? "prev-step" : "next-step").click();
      const step = await page.locator(".kit-build").evaluate(el => {
        const names = [".kit-step-progress strong", ".brick-progress [data-current]", ".kit-parts-scroll"]
          .map(sel => getComputedStyle(el.querySelector(sel)).animationName);
        return { direction: el.dataset.direction, names, duration: getComputedStyle(el.querySelector(".kit-parts-scroll")).animationDuration };
      });
      assert.equal(step.direction, direction);
      assert.deepEqual(step.names, reduced ? ["none", "none", "none"] : ["kit-step-pulse", "kit-step-pulse", "kit-step-reveal"]);
      (data.steps ??= []).push(step);
    }
    if (!reduced) { await page.waitForTimeout(850); await shot("step"); }
    for (let step = 2; step <= model.steps; step++) {
      await id("progress").filter({ hasText: `第 ${step} 步` }).waitFor();
      await id("next-step").click();
    }
    await id("finish").waitFor();
    data.confetti = await page.locator(".kit-paper-fall i").first().evaluate(el => ({
      animation: getComputedStyle(el).animationName, display: getComputedStyle(el.parentElement).display,
    }));
    assert.equal(data.confetti.animation, reduced ? "none" : "kit-paper");
    if (reduced) assert.equal(data.confetti.display, "none");
    data.done = await page.locator(".kit-finish").evaluate(el => [".kit-finish-heading h1", ".kit-finish-heading > span", ".kit-finish-actions"].map(sel => {
      const { animationName, animationDelay, animationDuration } = getComputedStyle(el.querySelector(sel));
      return { animationName, delay: parseFloat(animationDelay) * 1000, duration: parseFloat(animationDuration) * 1000 };
    }));
    assert.ok(data.done.every(d => reduced ? d.animationName === "none" : d.delay + d.duration <= 450 && d.duration > 0));
    if (!reduced) { assert.ok(data.done[1].delay > data.done[0].delay && data.done[2].delay > data.done[1].delay); await page.waitForTimeout(400); await shot("finished"); }
    await page.getByRole("button", { name: "查看我的作品" }).click();
    await press("workCard", ".work-card");
    await id("nav-inventory").click();
    await press("stockPlusMinus", ".rv-count-controls button");
    const plus = page.getByRole("button", { name: "增加一块1×1 圆薄板" });
    const other = page.getByRole("button", { name: "修改黄色2×4 砖", exact: true });
    await other.click();
    await id("delete").click();
    await wait(page, ".rv-undo");
    data.toastEnter = await page.locator(".rv-undo").evaluate(el => getComputedStyle(el).animationName);
    assert.equal(data.toastEnter, reduced ? "none" : "rv-toast-in");
    assert.equal(await other.count(), 0);
    await plus.click();
    if (!reduced) {
      await page.locator(".rv-undo").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      await shot("undo");
    }
    await page.getByRole("button", { name: "撤销" }).click();
    await other.waitFor();
    await page.locator(".rv-undo").waitFor({ state: "detached" });
    const live = await page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")));
    assert.equal(live.added.filter(row => row.part === "6141").reduce((n, row) => n + row.count, 0), 2);
    data.undoRestoredDeletedRowAndKeptInterveningAddition = true;
    assert.deepEqual(errors, []); assert.deepEqual(externalRequests, []);
    report[reducedMotion] = data;
  } finally { await page.close(); }
}

try {
  await exercise("no-preference");
  await exercise("reduce");
  await writeFile(path.join(out, "touch-motion.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("Touch, steps, finish, disclosure, undo and reduced motion passed,", report.css.keyframes.length, "CSS keyframes audited");
} finally { await browser.close(); }
