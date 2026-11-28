// Use the U3 review screenshot's stock and detections to compare identical first viewports.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { webkit } from "playwright";
import { launchBrowser, serveBuild, uiEvidenceDir } from "./ui-browser.mjs";

const out = uiEvidenceDir;
const raw = JSON.parse(await readFile("evidence/real/recognize-01-r1.json","utf8"));
const detections = ["d130","d371","d97","d52"].map(id => raw.detections.find(det => det.id === id));
const recognition = { ...raw, detections };
const added = [["6141",0,2], ["3003",14,1], ["3022",25,1], ["3069",14,1]].map(([part,colour,count]) => ({part,colour,count}));
const sizes = [["chromium",390,844],["chromium",375,667],["chromium",1280,800],["webkit",375,667]];
await mkdir(out,{recursive:true});

async function scenario(browser, origin, width, height, initial, options = {}) {
  const page = await browser.newPage({ viewport:{ width,height }, isMobile:width < 500, hasTouch:width < 500, locale:"zh-CN", deviceScaleFactor:1 });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/recognize", route => { errors.push("Real recognition request"); return route.abort(); });
  if (options.blankLibrary) {
    await page.route("**/library/index.json", route => route.fulfill({json:{models:[]}}));
    await page.route("**/library/adaptive.json", route => route.fulfill({json:{families:[]}}));
  }
  await page.goto(origin + "/samples/01.jpg");
  await page.evaluate(async data => {
    localStorage.setItem("pinsha-state-v1",JSON.stringify(data));
    if (!data.recognition.detections.length) return;
    const bytes = await (await fetch("/samples/01.jpg")).arrayBuffer();
    const db = await new Promise((resolve,reject) => {
      const request=indexedDB.open("pinsha",1);
      request.onupgradeneeded=()=>request.result.createObjectStore("kv");
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    await new Promise((resolve,reject)=>{
      const tx=db.transaction("kv","readwrite");
      tx.objectStore("kv").put({type:"image/jpeg",bytes},"photo");
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(tx.error);
    });
    db.close();
  }, {
    consented:true, screen:"results", consumedDetections:[], consumedAdded:[], edits:{}, works:[], added, recognition, ...initial,
  });
  await page.goto(origin + "/?mock=1");
  return { page, close:async () => { await page.close(); assert.deepEqual(errors,[]); } };
}
async function recommendations(browser, origin, engine, width, height, current) {
  const {page,close} = await scenario(browser,origin,width,height,{});
  const id = name => page.getByTestId(name);
  try {
    const card = id("plan-card").first();
    await card.waitFor();
    await card.locator("img").first().evaluate(image=>image.decode());
    const report = await card.evaluate(el => {
      const r = el.getBoundingClientRect();
      return {
        plan:el.dataset.plan, top:r.top, bottom:r.bottom, right:r.right, left:r.left, viewport:innerHeight,
        visibleHeight:Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(0,r.top)), cardHeight:r.height,
        windowScroll:window.scrollY, pageScroll:el.closest(".route-frame").scrollTop,
        horizontalOverflow:document.documentElement.scrollWidth-innerWidth,
        summary:document.querySelector('[data-testid="summary"]').textContent.trim(),
        organize:document.querySelector('[data-testid="organize-inventory"]').textContent.trim(),
        advice: [...document.querySelectorAll('[data-testid="crowded-hint"],[data-testid="few-parts"],[data-testid="photo-quality"]')].map(n=>n.textContent.trim()),
      };
    });
    await page.screenshot({path:out + "/" + (current?"after":"before") + "-results-" + engine + "-" + width + ".png"});
    if (!current) return report;
    assert.equal(report.windowScroll,0);
    assert.equal(report.pageScroll,0);
    assert.equal(report.visibleHeight,report.cardHeight);
    assert.equal(report.horizontalOverflow,0);
    assert.ok(report.top >= 0 && report.bottom <= height && report.left >= 0 && report.right <= width,JSON.stringify(report));
    assert.match(report.summary,/可用\s*5\s*块/);
    assert.match(report.organize,/整理零件.*待确认\s*4\s*块/);
    assert.equal(report.advice.length,1);
    assert.match(report.advice[0],/照片太小/);
    assert.equal(await id("quality-retake").isVisible(),true);
    const adviceStyle = await id("photo-quality").evaluate(el => {
      const css=getComputedStyle(el); return {bg:css.backgroundColor,size:parseFloat(css.fontSize)};
    });
    assert.equal(adviceStyle.bg,"rgba(0, 0, 0, 0)");
    assert.ok(adviceStyle.size >= 14 && adviceStyle.size <= 16);
    assert.ok((await id("retake").boundingBox()).y >= report.bottom);
    await id("organize-inventory").click();
    await id("inventory-tab-missing").waitFor();
    assert.equal(await id("inventory-tab-missing").getAttribute("aria-selected"),"true");
    assert.equal(await id("inventory-detection").count(),4);
    report.inventory = {
      available:await page.locator(".rv-stock-summary h2").innerText(),
      pending:await id("inventory-tab-missing").innerText(),
    };
    assert.match(report.inventory.available,/可用\s*5\s*块/);
    assert.match(report.inventory.pending,/待确认\s*4/);
    await page.locator(".route-frame").evaluate(el => el.scrollTo(0,0));
    const pendingTab=await id("inventory-tab-missing").boundingBox();
    assert.ok(pendingTab.y >= 0 && pendingTab.y + pendingTab.height <= height);
    await page.screenshot({path:out + "/inventory-counts-" + engine + "-" + width + ".png", animations:"disabled"});
    await id("nav-home").click();
    const home = page.locator(".entry-stock-counts");
    await home.waitFor();
    report.home = await home.innerText();
    assert.match(report.home,/可用\s*5\s*块.*待确认\s*4\s*块/);
    await home.scrollIntoViewIfNeeded();
    const homeCounts=await home.boundingBox();
    assert.ok(homeCounts.y >= 0 && homeCounts.y + homeCounts.height <= (await id("nav-home").boundingBox()).y);
    await page.screenshot({path:out + "/home-counts-" + engine + "-" + width + ".png", animations:"disabled"});
    return report;
  } finally { await close(); }
}
async function emptyCases(browser, origin) {
  const reports={};
  for (const [key, patch, options, title] of [
    ["emptyScan",{added:[],recognition:{...recognition, detections:[]}}, {}, "这张照片没有认出零件"],
    ["emptyLibrary",{}, {blankLibrary:true}, "暂时没有可推荐的图纸"],
    ["retainedInventory",{recognition:{...recognition,detections:[]}}, {}, "这张照片没有认出零件"],
  ]) {
    const {page,close}=await scenario(browser,origin,375,667,patch,options);
    try {
      const retake=page.getByTestId("retake");
      await page.getByText(title,{exact:true}).waitFor();
      assert.equal(await retake.count(),1);
      assert.equal(await page.getByTestId("add-manually").count(),1);
      const cardCount=await page.getByTestId("plan-card").count();
      if(key==="retainedInventory") {
        assert.ok(cardCount>0);
        await page.getByTestId("organize-inventory").click();
        const ready = page.getByTestId("inventory-tab-ready");
        await ready.waitFor();
        assert.equal(await ready.getAttribute("aria-selected"), "true");
        await page.evaluate(() => history.back());
        await page.getByTestId("result-list").waitFor();
      } else assert.equal(cardCount,0);
      if(key==="emptyScan") await page.screenshot({path:out+"/empty-results-375.png"});
      await retake.click();
      await page.getByTestId("photo-guide").waitFor();
      reports[key]={title,cardCount,retakeOpenedGuide:true};
    } finally {await close();}
  }
  for (const [count, crowded] of [[8, false], [9, false], [9, true]]) {
    const {page,close}=await scenario(browser,origin,375,667,{photoSize:{width:2000,height:1600},
      recognition:{...recognition,crowded,detections:raw.detections.slice(0,count)}});
    try {
      await page.getByTestId("plan-card").first().waitFor();
      assert.equal(await page.getByTestId("photo-quality").count(),0);
      assert.equal(await page.getByTestId("crowded-hint").count(),crowded ? 1 : 0);
      assert.equal(await page.getByTestId("few-parts").count(),!crowded && count < 9 ? 1 : 0);
      reports[crowded ? "oneHintForCrowdedScan" : count < 9 ? "oneHintForSmallScan" : "noHintForOrdinaryScan"]=true;
    } finally {await close();}
  }
  return reports;
}
const output = {};
for (const [name, dir] of [["baseline",process.argv[3]],["current",process.argv[2]??"web/dist"]]) {
  if(!dir) continue;
  const site=await serveBuild(dir), current=name==="current"; output[name]=[];
  try {
    for (const engine of ["chromium","webkit"]) {
      const browser = await (engine==="webkit"?webkit.launch():launchBrowser());
      try {
        for (const [_,width,height] of sizes.filter(s=>s[0]===engine)) {
          const row=await recommendations(browser,site.url,engine,width,height,current);
          console.log(name,engine,width,height,row.bottom);
          output[name].push({engine,width,height,...row});
        }
        if (current && engine==="chromium") output.emptyCases=await emptyCases(browser,site.url);
      } finally {await browser.close();}
    }
  } finally {site.close();}
}
await writeFile(out + "/results-hierarchy.json",JSON.stringify(output,null,2)+"\n");
