// One complete real01 replay per device, using Safari's engine on the iPhones.
import { chromium, webkit, devices } from "playwright";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const address = process.env.UI_PREVIEW || "http://127.0.0.1:5273";
const catalogue = JSON.parse(await readFile(path.join(root,"web/public/library/index.json"))).models;
const cases = [
  ["iPhone 13","toy","动物","duck-small"],
  ["iPhone 15","box",null,"box-mini-4x4-h1"],
  ["Pixel 7","base","2–3 人仔","base-podium-12x4"],
];
for (const [device,category,group,id] of cases) {
  const engine = device.startsWith("iPhone") ? webkit : chromium;
  const browser = await engine.launch(engine === chromium ? {channel:"chrome"} : {});
  const dir = path.join(root,"evidence/ui/devices",device.toLowerCase().replace(" ","-"));
  await mkdir(dir,{recursive:true});
  try {
    const page = await browser.newPage({...devices[device],locale:"zh-CN"});
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const network = [];
    await page.route("**/recognize", route => {network.push(route.request().url());return route.abort();});
    const el = id => page.getByTestId(id);
    const shot = async name => {
      await page.waitForTimeout(280);
      const small = await page.evaluate(() => [...document.querySelectorAll("body *")].flatMap(node => {
        const text = [...node.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent.trim()).join("");
        const rect = node.getBoundingClientRect();
        const size = parseFloat(getComputedStyle(node).fontSize);
        return text && rect.width && rect.height && rect.top < innerHeight && rect.bottom > 0 && size < 14
          ? [text.slice(0,18) + " " + size + "px"] : [];
      }));
      assert.deepEqual(small, [], device + " " + name + " visible font sizes");
      await page.screenshot({path:path.join(dir,name + ".png"),scale:"css",animations:"disabled"});
    };
    await page.goto(address + "/?mock=real01");
    await el("entry-" + category).waitFor();
    await shot("01-home");
    await el("entry-" + category).click();
    if (group) await page.getByRole("button",{name:group,exact:true}).click();
    const model = catalogue.find(m => m.id === id);
    const card = page.locator('[data-testid="target-card"]').filter({has:page.getByText(model.name,{exact:true})});
    const family = page.locator('[data-testid="target-card"][data-family="' + (model.family || model.id) + '"]');
    await family.waitFor();
    await shot("02-target");
    await (await card.count() ? card.first() : family).click();
    const variant = page.locator('[data-testid="target-variant"][data-model="' + id + '"]');
    if (await variant.count()) await variant.click();
    await el("agree").waitFor(); await shot("03-consent"); await el("agree").click();
    // Hold the recorded result until the scanner has actually been captured on slower mobile engines.
    let finishScanCapture;
    const captured = new Promise(resolve => { finishScanCapture = resolve; });
    await page.route(/\/recognize-01-r1(\.json|-[^/]+\.js)(\?.*)?$/, async route => {
      await captured;
      await route.continue();
    });
    await el("file-input").setInputFiles(path.join(root,"web/public/samples/01.jpg"));
    try {
      await el("recognizing").waitFor();
      await shot("04-recognizing");
      assert.equal(await el("recognizing").isVisible(), true);
    } finally { finishScanCapture(); }
    await el("target-action").waitFor();
    assert.match(await el("target-action").innerText(),/先确认/);
    await shot("05-pending");
    await el("target-action").click(); await el("confirm-part-sheet").waitFor(); await shot("06-confirm");
    let count = 0;
    while (await el("confirm-part-sheet").count()) {
      const batch = el("confirm-batch");
      await (await batch.isVisible() ? batch : el("target-candidate").first()).click();
      assert(++count < 60);
    }
    assert.match(await el("target-action").innerText(),/开始拼/);
    await shot("05-ready"); await el("target-action").click(); await el("start-build").waitFor(); await shot("07-detail");
    await el("start-build").click();
    const progress = el("progress");
    await progress.waitFor();
    const steps = Number((await progress.innerText()).match(/共\s*(\d+)\s*步/)[1]);
    assert(steps>0);
    for (let i=1;i<=steps;i++) {
      await shot("08-step-" + i);
      if (i === 1) {
        await el("step-part").first().click(); await el("photo-find").waitFor(); await shot("09-find"); await el("sheet-close").click();
      }
      if (i === 2) {
        await page.reload(); await progress.waitFor(); assert.match(await progress.innerText(),/第\s*2\s*步/);
      }
      await el("next-step").click();
    }
    await el("finish").waitFor(); await shot("10-complete");
    await page.getByRole("button",{name:"查看我的作品"}).click();
    await page.locator(".work-card").first().waitFor(); await shot("12-works");
    assert.deepEqual(errors,[]); assert.deepEqual(network,[]);
    console.log(device,id,{steps,confirmed:count,engine:browser.version()});
  } finally { await browser.close(); }
}
