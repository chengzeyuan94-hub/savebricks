// Local browser harness shared by the independent shape review and physical-ID regressions.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const historicalDir = path.join(root,"evidence/ui/target-review");
const out = process.env.REVIEW_OUTPUT || historicalDir;
const rawPath = "evidence/real-home/pred/IMG_7620-proto-2048.json";
const rawFile = await readFile(path.join(root,rawPath));
const raw = JSON.parse(rawFile);
const rawById = new Map(raw.detections.map(d => [d.id,d]));
const photo = path.join(root,"data/real-home/img2048/IMG_7620.jpg");
const hash = b => createHash("sha256").update(b).digest("hex");
const parts = JSON.parse(await readFile(path.join(root,"web/public/catalog/parts.json"))).parts;
const previous=JSON.parse(await readFile(path.join(historicalDir,"old.json"),"utf8"));
assert.equal(previous.libraryIds.length,180);
const libraryDir=process.env.REVIEW_LIBRARY_DIR || path.join(root,"web/public/library");
const adaptiveBytes=await readFile(path.join(libraryDir,"adaptive.json"));
const sourceIndex=JSON.parse(await readFile(path.join(libraryDir,"index.json")));
const byModelId = new Map(sourceIndex.models.map(model=>[model.id,model]));
// Rebuild the original public index from its ID order. Later additions do not change the comparison.
const libraryIds=previous.libraryIds;
const library=libraryIds.map(id=>{
  const model=byModelId.get(id);
  assert(model,"Missing baseline model: " + id);
  return model;
});
const libraryBytes=Buffer.from(JSON.stringify({...sourceIndex,models:library},null,1)+"\n");
if(previous){
  assert.equal(hash(libraryBytes),previous.librarySHA256,"The baseline catalogue changed; supply the matching REVIEW_LIBRARY_DIR.");
  assert.equal(hash(adaptiveBytes),previous.adaptiveSHA256);
  assert.equal(hash(rawFile),previous.rawSHA256);
}
const cases = [
  {id:"mini-bench-four",category:"toy",group:"家具"},
  {id:"handful-canal-boat",category:"toy",group:"交通"},
  {id:"base-a-frame",category:"base",group:"1 人仔"},
];
const wire = {image:{width:raw.size[0],height:raw.size[1]},detections:raw.detections,crowded:false,version:raw.segmenter};
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("pinsha-state-v1")));
const rawId = id => id.split(":").at(-1);

async function pickTarget(page,c,fromHome=true) {
  const el=k=>page.getByTestId(k), model=library.find(m=>m.id===c.id);
  if(fromHome) await el("entry-"+c.category).click();
  else {
    await el("last-inventory").click();
    if(c.category!=="toy") await el("category-"+c.category).click();
  }
  const group=page.getByRole("button",{name:c.group,exact:true});
  await group.waitFor();
  if(await group.getAttribute("aria-pressed")!=="true") await group.click();
  await page.locator('[data-testid="target-card"][data-family="'+(model.family||model.id)+'"]').click();
  const variant=page.locator('[data-testid="target-variant"][data-model="'+c.id+'"]');
  if(await variant.count()) await variant.click();
}

async function startTargetReplay(browser,{origin,target=cases[0]}) {
  const url=new URL(origin);
  assert(url.hostname==="127.0.0.1" && url.protocol==="http:" && url.port && !["5273","8273"].includes(url.port),
    "Use an isolated loopback preview, never the live recognizer.");
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,locale:"zh-CN",isMobile:true,hasTouch:true});
  const page=await context.newPage(), el=k=>page.getByTestId(k);
  page.setDefaultTimeout(12000);
  let posts=0;
  const blocked=[];
  await context.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin){blocked.push(url.origin);return route.abort();}
    if(url.pathname==="/library/index.json" || url.pathname==="/library/adaptive.json"){
      const body=url.pathname.endsWith("/index.json")?libraryBytes:adaptiveBytes;
      return route.fulfill({contentType:"application/json",body});
    }
    if(url.pathname==="/replay/recognize"){
      assert.equal(route.request().method(),"POST");posts++;
      return route.fulfill({json:wire});
    }
    return route.continue();
  });
  await page.addInitScript(()=>{
    window.reviewClicks=[];
    document.addEventListener("click",e=>{
      if(!e.isTrusted || !(e.target instanceof Element)) return;
      const button=e.target.closest('button,[role="button"],[role="tab"]');
      if(button)window.reviewClicks.push({screen:document.body.dataset.screen,control:button.dataset.testid??"",text:(button.innerText.trim() || button.getAttribute("aria-label") || "").replace(/\s+/g," ").slice(0,100)});
    },true);
  });
  try {
    await page.goto(origin);await pickTarget(page,target);await el("photo-guide").waitFor();
    // Historical builds opened consent on entry. Current builds ask only after choosing an input.
    if (await el("photo-consent").count()) {
      await el("agree").click();
      await el("file-input").setInputFiles(photo);
    } else {
      await el("pick-photo").click();
      const chooser = page.waitForEvent("filechooser");
      await el("agree").click();
      await (await chooser).setFiles(photo);
    }
    await el("target-result").waitFor();
    assert.equal(await el("target-result").getAttribute("data-plan"),target.id);
    const assertIsolated=()=>{assert.equal(posts,1);assert.deepEqual(blocked,[]);};
    assertIsolated();
    return {page,context,assertIsolated};
  }catch(error){await context.close();throw error;}
}

async function backToHome(page) {
  for (let i=0; i<8; i++) {
    if (await page.getByTestId("last-inventory").isVisible() && await page.getByTestId("entry-toy").isVisible()) return;
    const screen = await page.locator("body").getAttribute("data-screen");
    await page.getByTestId("back").click();
    await page.waitForFunction(previous => document.body.dataset.screen !== previous,screen);
  }
  throw Error("Could not return to Home from the selected drawing");
}

export {root,out,historicalDir,backToHome,rawPath,rawFile,raw,rawById,hash,parts,adaptiveBytes,libraryBytes,library,
  cases,saved,rawId,pickTarget,startTargetReplay};
