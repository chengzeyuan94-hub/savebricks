// node e2e/gateway-resume.mjs <served gateway build URL> <photo> [chromium|webkit]
// Build with VITE_RECOGNITION=gateway VITE_GATEWAY_URL=… and serve it (e.g. `vite preview --outDir …`).
// Real recognition through a running gateway (deploy/stepx/dev-gateway.ts or the hosted function):
// upload a photo, reload the page while it is being recognised, and check that the same task
// continues (one upload only) and ends on the results page.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const [siteUrl, photo, engine = "chromium"] = process.argv.slice(2);
assert(siteUrl && photo, "Pass the served build URL and a photo path");
const site = { url: siteUrl.replace(/\/+$/, "") };
const browser = engine === "webkit" ? await webkit.launch() : await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: engine !== "webkit", hasTouch: true, locale: "zh-CN" });
const page = await context.newPage();
const t0 = Date.now();
const t = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
const uploads = [], polls = [];
page.on("request", r => {
  if (r.method() === "POST" && !r.url().startsWith(site.url)) uploads.push(r.url());
  if (r.method() === "GET" && r.url().includes("task_id=")) polls.push(r.url());
});
const errors = [];
page.on("pageerror", e => errors.push(e.message));

await page.goto(site.url + "/");
await page.getByTestId("take-photo").or(page.getByText("拍一堆积木")).first().click();
page.on("filechooser", chooser => chooser.setFiles(photo));
await page.getByTestId("pick-photo").click();
const consent = page.getByTestId("photo-consent");
await consent.waitFor();
const note = await page.getByTestId("consent-note").innerText();
assert.match(note, /lego\.groundrl\.com/);
await page.getByTestId("agree").click();
await page.getByTestId("recognizing").waitFor();
await page.waitForFunction(() => document.querySelector("[data-testid=recognition-backend]"), null, { timeout: 30_000 });
const before = await page.getByTestId("recognizing").innerText();
console.log(t(), "WAITING", before.replace(/\s+/g, " "));
const taskBefore = new URL(polls.at(-1)).searchParams.get("task_id");

await page.reload();
await page.getByTestId("recognizing").waitFor({ timeout: 20_000 });
console.log(t(), "AFTER RELOAD", (await page.getByTestId("recognizing").innerText()).replace(/\s+/g, " "));
await page.waitForFunction(() => location.pathname, null);
await page.getByTestId("recognizing").waitFor({ state: "detached", timeout: 600_000 });
const taskAfter = new URL(polls.at(-1)).searchParams.get("task_id");
const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
console.log(t(), "END", text.slice(0, 200));
await page.screenshot({ path: `/tmp/gateway-${engine}-result.png` });
const report = { engine, uploads: uploads.length, polls: polls.length, sameTask: taskBefore === taskAfter, errors, seconds: Math.round((Date.now() - t0) / 1000) };
console.log(JSON.stringify(report));
assert.equal(uploads.length, 1, "uploaded more than once");
assert.ok(report.sameTask, "task changed after reload");
assert.ok(!/识别遇到问题/.test(text), "ended in an error");
assert.deepEqual(errors, []);
await browser.close();
await site.close?.();
