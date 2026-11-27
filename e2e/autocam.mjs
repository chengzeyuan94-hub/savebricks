// Checks the automatic camera turn: a piece placed behind a tall wall must trigger a turn.
// Usage: node e2e/autocam.mjs   (dev server on :5273)
import { chromium } from "playwright";
const steps = [
  [{ part: "3034", colour: 15, x: 0, z: 0, layer: 0, rot: 0 }],
  [{ part: "3008", colour: 4, x: 0, z: 0, layer: 1, rot: 0 }],
  [{ part: "3008", colour: 4, x: 0, z: 0, layer: 4, rot: 0 }],
  [{ part: "3008", colour: 4, x: 0, z: 0, layer: 7, rot: 0 }],
  [{ part: "3005", colour: 14, x: 3, z: 1, layer: 1, rot: 0 }],
];
const model = { id: "autocam-test", name: "自动转视角测试", difficulty: 1, steps };
const match = {
  modelId: model.id, adaptive: false, buildable: true, missing: [], missingCount: 0, nearlyBuildable: false,
  assignment: steps.map((s) => s.map((p) => p.colour)), assigned: steps.map((s) => s.map(() => true)),
  exactColourShare: 1, inventoryShare: 1, pieces: 5, score: 1,
};
const state = { screen: "build", edits: {}, added: [], consumedDetections: [], consumedAdded: [],
  plan: { key: "f:autocam-test", model, match, detFor: steps.map((s) => s.map(() => null)), step: 3 } };
const b = await chromium.launch({ channel: "chrome", headless: true });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
await page.goto("http://127.0.0.1:5273/");
await page.evaluate((s) => localStorage.setItem("pinsha-state-v1", JSON.stringify(s)), state);
await page.reload();
await page.getByTestId("next-step").waitFor();
await page.waitForTimeout(1200);
const before = await page.evaluate(() => window.__pinshaAutoTurns ?? 0);
await page.screenshot({ path: "evidence/web/autocam-1-before.png" });
await page.getByTestId("next-step").click();
await page.waitForTimeout(1800);
const after = await page.evaluate(() => window.__pinshaAutoTurns ?? 0);
await page.screenshot({ path: "evidence/web/autocam-2-after.png" });
console.log(JSON.stringify({ turnsBeforeHiddenStep: before, turnsAfterHiddenStep: after }));
await b.close();
