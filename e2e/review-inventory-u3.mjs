// The four detection ballots and their coordinates come unchanged from the public sample replay.
// The supplemental manual stock makes four different moulds eligible together; this is a layout fixture.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { webkit } from "playwright";
import { uiEvidenceDir, launchBrowser, serveBuild } from "./ui-browser.mjs";

const output = uiEvidenceDir;
const raw = JSON.parse(await readFile("evidence/real/recognize-01-r1.json"));
// d433 is the same 2×4 plate mould as d97, with enough contrast for the four-item layout.
const recognition = { ...raw, detections: ["d130", "d371", "d433", "d52"].map(id => raw.detections.find(d => d.id === id)) };
const added = [["6141", 0, 2], ["3003", 14, 1], ["3022", 25, 1], ["3069", 14, 1]].map(([part, colour, count]) => ({part, colour, count}));
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")));
async function seed(page, origin, target, exposure = recognition) {
  await page.goto(origin + "/samples/01.jpg");
  await page.evaluate(async ({ recognition, added, target }) => {
    const bytes = await (await fetch("/samples/01.jpg")).arrayBuffer();
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("pinsha", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("kv");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put({ type: "image/jpeg", bytes }, "photo");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    localStorage.setItem("pinsha-state-v1", JSON.stringify({ screen: "results", recognition, added, target, consented: true, edits: {}, consumedAdded: [], consumedDetections: [], works: [] }));
  }, { recognition: exposure, added, target: target ? { category:"toy", planId:"duck-small" } : undefined });
  await page.goto(origin + "/?mock=1");
  await page.getByTestId("result-list").waitFor();
}

async function checkDelayedAndMissingPhotos(page, origin) {
  // Only the original exposure has a stored JPEG. Hold its decoder so the user can open review first.
  await page.addInitScript(() => {
    const gate = new Promise(resolve => { window.releaseReviewPhoto = resolve; });
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      return this.src.startsWith("blob:") ? gate.then(() => decode.call(this)) : decode.call(this);
    };
  });
  const photos = ["original", "missing"].map(id => ({ id, ...recognition.image }));
  const detections = recognition.detections.map((d, index) => ({ ...d, photoId: index < 2 ? "original" : "missing" }));
  await seed(page, origin, true, { ...recognition, photos, detections });
  const el = name => page.getByTestId(name);
  await el("target-action").click();
  await page.getByText("正在准备核对照片…").waitFor();
  assert.equal(await el("confirm-batch").count(), 0);
  await page.evaluate(() => window.releaseReviewPhoto());
  await el("confirm-batch").waitFor();
  const ids = await el("review-piece").evaluateAll(nodes => nodes.map(node => node.dataset.detection).sort());
  assert.deepEqual(ids, ["d130", "d371"]);
  await el("confirm-batch").click();
  await el("single-review").waitFor();
  const single = await el("single-review").getAttribute("data-detection");
  assert(["d433", "d52"].includes(single));
  return { batchWhileDecoding: 0, eligibleFromOriginal: ids, individualFromMissing: single };
}
async function inspect(browser, origin, width, height, engine, baseline) {
  const context = await browser.newContext({ viewport: {width,height}, isMobile:width < 500, hasTouch:width < 500, locale:"zh-CN", deviceScaleFactor:1 });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await context.route("**/recognize", () => { throw Error("Unexpected recognition request"); });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const el = id => page.getByTestId(id);
    const report = {engine,width,height,baseline};
    const shot = async name => {
      if (baseline || width !== 375 || engine !== "chromium") return;
      await page.waitForTimeout(320);
      const thumbs = name === "target-review-single-375" ? ".review-options .thumb" : name === "inventory-edit-375" ? ".part-grid .thumb" : null;
      if (thumbs) await page.waitForFunction(selector => {
        const nodes = [...document.querySelectorAll(selector)].filter(node => {
          const box = node.getBoundingClientRect(), scroll = node.closest(".sheet-body").getBoundingClientRect();
          return box.top < scroll.bottom && box.bottom > scroll.top;
        });
        return nodes.length > 0 && nodes.every(node => node.querySelector("img")?.naturalWidth);
      }, thumbs);
      await page.screenshot({path:path.join(output,name + ".png")});
    };
    await seed(page, origin, true);
    // Count the yellow action and the additional yellow badge independently of theme class names.
    report.yellowInTarget = Number(await el("target-action").innerText() === "先确认") + await el("target-result").locator(".brick-badge-confirm").count();
    await el("target-action").click();
    await el("confirm-batch").waitFor();
    await page.waitForTimeout(320);
    report.ballot = await el("confirm-batch").evaluate(e => {
      const r=e.getBoundingClientRect(), body=e.closest(".sheet").querySelector(".sheet-body");
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return { pieces:e.textContent.trim(),top:Math.round(r.top),bottom:Math.round(r.bottom),touchHeight:r.height,scrollTop:body.scrollTop,
        scrollable:body.scrollHeight-body.clientHeight,hit:e.contains(hit),horizontalOverflow:document.documentElement.scrollWidth-innerWidth };
    });
    assert.equal(await el("review-piece").count(),4);
    if (!baseline) {
      report.reviewPhotos = await el("review-piece").locator("svg.photo").evaluateAll(images => images.map(svg => {
        const rect = svg.getBoundingClientRect(), view = svg.viewBox.baseVal, object = svg.querySelector("polygon.hl").getBBox();
        return { width: rect.width, height: rect.height, contextWidth: view.width / object.width, contextHeight: view.height / object.height };
      }));
      assert(report.reviewPhotos.every(photo => photo.width >= 96 && photo.height >= 96));
      assert(report.reviewPhotos.every(photo => photo.contextWidth >= 2 && photo.contextHeight >= 2));
      assert.equal(report.yellowInTarget,1);
      assert(report.ballot.hit && report.ballot.bottom <= height && !report.ballot.scrollTop && report.ballot.touchHeight >= 48);
      assert.equal(report.ballot.horizontalOverflow,0);
      assert.equal(await el("reject-piece").count(),4);
      assert(await el("reject-piece").evaluateAll(nodes=>nodes.every(n=>n.offsetWidth>=48 && n.offsetHeight>=48)));
      await shot("target-review-batch-375");
      const reject = el("reject-piece").first(), id = await reject.getAttribute("data-detection");
      await reject.click();
      assert.equal((await stored(page)).edits[id].noCandidate,true);
      assert.equal((await stored(page)).edits[id].confirmed,undefined);
      await el("review-piece").first().click();
      assert.equal(await el("target-candidate").count(),3);
      const measures=await el("target-candidate").evaluateAll(nodes=>nodes.map(n=>{
        const label=n.querySelector("b").firstChild,ix=label.textContent.indexOf("薄板");
        const range=document.createRange();
        const y=i=>{range.setStart(label,i);range.setEnd(label,i+1);return range.getBoundingClientRect().y};
        return {width:n.offsetWidth,height:n.offsetHeight,wraps:ix!==-1 && y(ix)!==y(ix+1)};
      }));
      assert(measures.every(m=>m.width>=48 && m.height>=48 && !m.wraps && Math.abs(m.width-measures[0].width)<=1));
      await shot("target-review-single-375");
    }
    await el("sheet-close").click();
    await el("confirm-part-sheet").waitFor({state:"detached"});
    await el("target-result").waitFor();
    await page.getByRole("button",{name:"我的零件",exact:true}).click();
    await el("inventory-tab-missing").click();
    const row = el("inventory-detection").first();
    const count=Number((await el("inventory-tab-ready").innerText()).match(/\d+/)[0]);
    await row.click();
    await el("edit-sheet").waitFor();
    report.hasEditCrop=await el("edit-crop").count()===1;
    if (!baseline) {
      assert.equal(report.hasEditCrop,true);
      assert.match(await page.locator(".rv-stock-summary").innerText(),/可用\s*5\s*块/);
      assert.equal(await el("back").count(),0);
      assert.equal(await page.locator(".rv-stock-actions").evaluate(e=>getComputedStyle(e).position),"static");
      assert.equal(await el("edit-crop").locator("polygon.hl").count(),1);
      const photo=await el("edit-crop").evaluate(async svg=>{
        const img=new Image(); img.src=svg.querySelector("image").getAttribute("href"); await img.decode();
        return {crop:svg.viewBox.baseVal.width,full:Number(svg.querySelector("image").getAttribute("width")),imageWidth:img.naturalWidth};
      });
      assert(photo.crop<photo.full && photo.imageWidth>0);
      report.editPhoto=photo;
      const original=await stored(page);
      await shot("inventory-edit-375");
      await el("pick-3005").click();
      await page.getByRole("button",{name:"换颜色",exact:true}).click();
      await el("colour-4").click();
      assert.deepEqual((await stored(page)).edits,original.edits);
      await el("sheet-close").click();
      await el("edit-sheet").waitFor({state:"detached"});
      assert.deepEqual((await stored(page)).edits,original.edits);
      const id=await row.getAttribute("data-detection");
      await row.click();
      await el("pick-3005").click();
      await page.getByRole("button",{name:"换颜色",exact:true}).click();
      await el("colour-4").click();
      await el("edit-save").click();
      await el("edit-sheet").waitFor({state:"detached"});
      const updated=(await stored(page)).edits[id];
      assert.equal(updated.part,"3005"); assert.equal(updated.colour,4); assert.equal(updated.confirmed,true);
      assert.equal(Number((await el("inventory-tab-ready").innerText()).match(/\d+/)[0]),count+1);
      await el("inventory-tab-ready").click();
      await page.getByRole("button",{name:/修改红色1×1 砖/}).click();
      await el("delete").click();
      await page.getByRole("button",{name:"撤销"}).waitFor();
      assert.equal((await stored(page)).edits[id].deleted,true);
      await page.getByRole("button",{name:"撤销"}).click();
      assert.deepEqual((await stored(page)).edits[id],updated);
      report.undoRestoresConfirmedPiece=true;
      await el("inventory-add").click();
      const colours=await el("add-sheet").evaluate(s=>[s,s.querySelector(".sheet-confirm")].map(e=>getComputedStyle(e).backgroundColor));
      assert.equal(colours[0],colours[1]);
      await el("sheet-close").click();
      await el("add-sheet").waitFor({state:"detached"});
    }
    await seed(page,origin,false);
    await el("plan-card").first().waitFor();
    report.secondPlansButton=await el("see-plans").count();
    report.oldReviewCards=await el("uncertain-item").count();
    if (!baseline) {
      assert.equal(report.secondPlansButton,0); assert.equal(report.oldReviewCards,0);
      assert.match(await el("summary").innerText(), /可用\s*5\s*块/);
      assert.match(await el("organize-inventory").innerText(), /整理零件.*待确认\s*4\s*块/);
      await shot("results-no-target-375");
      await el("organize-inventory").click();
      await el("inventory-tab-ready").waitFor();
      assert.equal(await el("inventory-tab-missing").getAttribute("aria-selected"), "true");
      if (width === 375) report.photoSources = await checkDelayedAndMissingPhotos(page, origin);
    }
    assert.deepEqual(errors,[]);
    return report;
  } finally { await context.close(); }
}
await mkdir(output,{recursive:true});
const releases = [{dir:process.argv[2]??"web/dist",baseline:false}];
if (process.argv[3]) releases.unshift({dir:process.argv[3],baseline:true});
const data=[];
for (const {dir,baseline} of releases) {
  const server=await serveBuild(dir);
  try {
    for (const engine of baseline ? ["chromium"] : ["chromium","webkit"]) {
      const browser=await (engine==="chromium"?launchBrowser():webkit.launch());
      try {
        const sizes=engine==="webkit"?[[375,667],[390,844]]:[[375,667],[390,844],[1280,800]];
        for (const [w,h] of sizes) {
          const result=await inspect(browser,server.url,w,h,engine,baseline);
          data.push(result); console.log(JSON.stringify(result));
        }
      } finally { await browser.close(); }
    }
  } finally { server.close(); }
}
await writeFile(path.join(output,"review-inventory.json"),JSON.stringify(data,null,2)+"\n");
