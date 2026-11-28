// node e2e/assembly-usability.mjs after [production-dir]; "baseline" records the frozen v10-U2 build.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { webkit } from "playwright";
import { uiEvidenceDir, launchBrowser, serveBuild } from "./ui-browser.mjs";

const [phase = "after", directory = "web/dist"] = process.argv.slice(2);
assert(["baseline", "after"].includes(phase));
const after = phase === "after";
const dir = uiEvidenceDir;
await mkdir(dir, {recursive:true});
const { models } = JSON.parse(await readFile("web/public/library/index.json"));
const recognition = JSON.parse(await readFile("evidence/real/recognize-01-r1.json"));
const site = await serveBuild(directory);

async function seededPage(browser, width, height, screen, id, step, changeColours = false) {
  const mobile = width < 600;
  const page = await browser.newPage({ viewport: {width,height}, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1, locale: "zh-CN" });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/recognize", route => { errors.push("Unexpected recognition request"); return route.abort(); });
  const raw = models.find(m => m.id === id);
  const model = { ...raw, steps: raw.placements };
  const assignment = model.steps.map(row => row.map(p => p.colour === "any" ? 71 : p.colour));
  if (changeColours) assignment[1][0] = 2; // One green brick in the duck's otherwise yellow flexible body.
  const pieces = model.steps.flat().length;
  const match = { modelId: id, assignment, assigned: model.steps.map(row => row.map(() => true)),
    adaptive: false, buildable: true, missing: [], missingCount: 0, nearlyBuildable: false, inventoryShare: 1, pieces, score: 1,
    exactColourShare: changeColours ? (pieces - 1) / pieces : 1 };
  const detections = [...recognition.detections];
  const plan = { key: "f:" + id, model, match, step, detFor: model.steps.map((row, si) => row.map((p, pi) => {
    const index = detections.findIndex(d => d.part === p.part && d.colour === assignment[si][pi]);
    return index === -1 ? null : detections.splice(index, 1)[0].id;
  })) };
  await page.goto(site.url + "/samples/01.jpg");
  await page.evaluate(async initial => {
    const bytes = await (await fetch("/samples/01.jpg")).arrayBuffer();
    await new Promise((resolve,reject) => {
      const req = indexedDB.open("pinsha", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction("kv","readwrite");
        tx.objectStore("kv").put({type:"image/jpeg",bytes}, "photo");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    localStorage.setItem("pinsha-state-v1", JSON.stringify(initial));
  }, { screen, selected:plan, plan, recognition, consented:true });
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;

    window.sceneProbe = {clear: 0, draw: 0, detailDrawn: false};
    const forViewer = gl => ["detail-viewer","build-viewer","done-viewer"].includes(gl.canvas.parentElement?.dataset.testid);
    for (const method of ["clear","drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]) {
      const orig = proto[method];
      proto[method] = function(...args) {
        const result = orig.apply(this,args);
        if (forViewer(this)) {
          if (method === "clear") window.sceneProbe.clear++;
          if (method.startsWith("draw")) {
            window.sceneProbe.draw++;
            if (this.canvas.parentElement.dataset.testid === "detail-viewer") window.sceneProbe.detailDrawn = true;
          }
        }
        return result;
      };
    }
  });
  await page.goto(site.url + "/?mock=real01");
  await page.getByTestId(screen + "-viewer").waitFor();
  await page.waitForFunction(() => window.sceneProbe.draw > 0);
  return { page, errors };
}

async function touchInput(page, engine) {
  // Playwright exposes CDP publicly. WK's local inspector transport supplies the native
  // multi-contact command, which its high-level touchscreen API currently limits to taps.
  const session = engine === "webkit" ? page._connection.toImpl(page).delegate._pageProxySession : await page.context().newCDPSession(page);
  let active = [];
  return (type, points = []) => {
    if (points.length) active = points;
    // CDP describes the remaining contacts. WK's release event names the contacts lifted.
    const touchPoints = engine === "webkit" && type === "touchEnd" ? active : points;
    return session.send("Input.dispatchTouchEvent", {type, modifiers:0, touchPoints});
  };
}
const sleep = (ms) => new Promise(resolve => setTimeout(resolve,ms));

async function buildCheck(browser, engine, width, height) {
  const {page, errors} = await seededPage(browser,width,height,"build","plane",1);
  try {
    const id = k => page.getByTestId(k);
    const rail = page.locator(".kit-parts-scroll");
    const step = () => id("progress").innerText();
    const start = await step();
    const log = await page.evaluate(() => {
      const rail = document.querySelector(".kit-parts-scroll"), scene = document.querySelector(".viewer canvas");
      const gl = scene.getContext("webgl2"), debug=gl.getExtension("WEBGL_debug_renderer_info");
      return {renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL), viewport: [innerWidth,innerHeight], documentHeight:document.documentElement.scrollHeight,
        horizontalOverflow:document.documentElement.scrollWidth - innerWidth, buttonBottom: document.querySelector('[data-testid="next-step"]').getBoundingClientRect().bottom,
        railWidth: rail.clientWidth, railContent: rail.scrollWidth, groups: rail.querySelectorAll(".kit-step-part").length};
    });
    assert.equal(log.horizontalOverflow,0);
    if(after) {
      assert.equal(log.documentHeight,height);
      assert(log.buttonBottom <= height);
      const controls = await page.locator(".kit-build button").evaluateAll(nodes => nodes.map(el => [el.offsetWidth,el.offsetHeight]));
      assert(controls.every(([w,h]) => w>=48 && h>=48), "build controls have at least a 48px target");
    }
    await page.waitForTimeout(3300);
    const sample = async () => {
      const before = await page.evaluate(() => ({...window.sceneProbe}));
      await page.waitForTimeout(1000);
      return page.evaluate(b => ({ clear:sceneProbe.clear-b.clear,draw:sceneProbe.draw-b.draw }),before);
    };
    log.idle1s = await sample();
    if(after) assert.deepEqual(log.idle1s,{clear:0,draw:0});
    if(after && engine === "chromium" && width===375) await page.screenshot({path:path.join(dir,"build-375.png")});
    let touch;
    const railBox = await rail.boundingBox(), y = Math.floor(railBox.y + 5);
    const x = Math.floor(railBox.x + Math.min(railBox.width - 12,280));
    if (width < 600) {
      assert(log.railContent>log.railWidth);
      touch=await touchInput(page,engine);
      await touch("touchStart",[{x,y,id:1}]);
      for(let i=1;i<=12;i++) { await touch("touchMove",[{x:x-i*12,y,id:1}]); await sleep(12); }
      await touch("touchEnd");
      await page.waitForTimeout(200);
      log.nativeRailScroll = await rail.evaluate(el => el.scrollLeft);
      log.nativeRailHeldStep = (await step())===start;
      if (engine === "webkit") {
        // macOS WK Inspector sends trusted touch/pointer events, but its mobile emulation
        // doesn't deliver the system pan. Exercise the separate native scrolling channel.
        const wk = page._connection.toImpl(page).delegate;
        await wk._session.send("Page.updateScrollingState");
        await page.evaluate(() => new Promise(requestAnimationFrame));
        await wk._pageProxySession.send("Input.dispatchWheelEvent", {x,y,deltaX:120,deltaY:0,modifiers:0});
        await page.waitForFunction(() => document.querySelector(".kit-parts-scroll").scrollLeft > 24);
        log.nativeWheelScroll = await rail.evaluate(el => el.scrollLeft);
        assert.equal(await step(),start);
      } else if (after) assert(log.nativeRailScroll>24, "native touch pan scrolls the material rail");
      if (after) assert(log.nativeRailHeldStep, "touch on the rail must not change step");
    }
    // Include pointer drags (mouse/trackpad) for which the browser does not take over native touch scrolling.
    await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x-110,y+1,{steps:6}); await page.mouse.up();
    log.pointerRailHeldStep = (await step()) === start;
    if(after) assert(log.pointerRailHeldStep);
    if(!after) return log;
    await page.keyboard.press("ArrowRight");
    assert.match(await step(), /第 3 步/);
    await page.keyboard.press("ArrowLeft");
    assert.equal(await step(),start);
    log.keyboardBothDirections=true;
    if(engine==="chromium"){
      await page.emulateMedia({reducedMotion:"reduce"}); // Keep the highlight constant for pixel comparison.
      const reset = page.getByRole("button",{name:"回正视角"});
      await reset.click();
      await page.waitForTimeout(100);
      const image = async () => createHash("sha256").update(await id("build-viewer").locator("canvas").screenshot()).digest("hex");
      const home = await image();
      const box=await id("build-viewer").boundingBox(), cx=box.x+box.width*.45, cy=box.y+box.height*.5;
      await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+70,cy+15,{steps:8});await page.mouse.up();
      await page.waitForTimeout(150);
      assert.notEqual(await image(),home,"drag changes the rendered viewpoint");
      await reset.click(); await page.waitForTimeout(100);
      assert.equal(await image(),home,"reset restores the rendered model pixel for pixel");
      await page.emulateMedia({reducedMotion:"no-preference"});
      log.resetRestoresFraming=true;
    }
    await id("step-part").first().click({position:{x:12,y:18}});
    assert(await id("photo-find").isVisible());
    log.cardEdgeOpensFinder = true;
    if(width<600){
      const zoom=id("find-zoom");
      await zoom.waitFor();
      await page.waitForTimeout(650);
      const camera=()=>zoom.evaluate(el=>el.viewBox.baseVal.width);
      const first=await camera(), box=await zoom.boundingBox();
      const ring=zoom.locator(".kit-ring-core"), target=await ring.boundingBox();
      const startX=Math.max(box.x+26,Math.min(target.x+target.width/2,box.x+box.width-26));
      const startY=Math.max(box.y+5,Math.min(target.y+target.height/2,box.y+box.height-5));
      const pair = i => {
        // Pinch the marked brick itself, bringing it towards the centre as a child would.
        const d=24+i*4, x=Math.round(startX+(box.x+box.width/2-startX)*i/8);
        const y=Math.round(startY+(box.y+box.height/2-startY)*i/8);
        return [{x:x-d,y,id:2},{x:x+d,y,id:3}];
      };
      await touch("touchStart",pair(0));
      for(let i=1;i<=8;i++) { await touch("touchMove",pair(i)); await sleep(14); }
      await touch("touchEnd");
      await page.waitForTimeout(150);
      log.pinchWidths=[first,await camera()];
      assert(log.pinchWidths[1]<first*.8,"two native touch contacts zoom the finder");
      const zoomed=await ring.boundingBox();
      assert(Math.abs(zoomed.x+zoomed.width/2-box.x-box.width/2)<box.width*.20);
      assert(Math.abs(zoomed.y+zoomed.height/2-box.y-box.height/2)<box.height*.20);
      assert.equal(await step(),start);
      if (engine==="webkit") await page.screenshot({path:path.join(dir,"find-webkit-"+width+".png")});
      const head=await page.locator(".sheet-head").boundingBox(), hx=Math.round(head.x+head.width*.45), hy=Math.round(head.y+15);
      await touch("touchStart",[{x:hx,y:hy,id:4}]);
      for(let i=1;i<=7;i++) await touch("touchMove",[{x:hx,y:hy+i*17,id:4}]);
      await touch("touchEnd");
    } else {
      await id("sheet-close").click();
    }
    await id("photo-find").waitFor({state:"detached"});
    log.scrollUnlocked=await page.evaluate(()=>!document.documentElement.classList.contains("modal-scroll-lock"));
    assert(log.scrollUnlocked);
    await id("back").click();
    await id("detail-viewer").locator("canvas").waitFor();
    await page.waitForFunction(() => window.sceneProbe.detailDrawn);
    await page.waitForTimeout(300);
    log.detailIdle1s = await sample();
    assert.deepEqual(log.detailIdle1s,{clear:0,draw:0});
    assert.deepEqual(errors,[]);
    return log;
  }finally{await page.close();}
}

async function previewCheck(browser, screen) {
  const {page,errors}=await seededPage(browser,390,844,screen,"duck-small",0,true);
  try{
    await page.emulateMedia({reducedMotion:"reduce"});
    const canvas=page.locator('[data-testid="'+screen+'-viewer"] canvas');
    const rgb=async image=>page.evaluate(async base64=>{
      const img=new Image();img.src="data:image/png;base64,"+base64; await img.decode();
      const c=document.createElement("canvas");c.width=img.width;c.height=img.height;
      const ctx=c.getContext("2d");ctx.drawImage(img,0,0);const b=ctx.getImageData(0,0,c.width,c.height).data;
      let green=0;for(let i=0;i<b.length;i+=4)if(b[i+1]>b[i]*1.35 && b[i+1]>b[i+2]*1.35 && b[i+1]>44)green++;
      return green;
    },image.toString("base64"));
    const toggle=page.locator(".kit-colour-toggle");
    const snapshot=async()=>{await page.waitForTimeout(270);return rgb(await canvas.screenshot());};
    const original=await snapshot();await toggle.click();const mine=await snapshot();
    if (after) {
      assert(mine>original+100,"the assigned green brick is visible even when its group has mixed colours");
      assert.equal(await page.locator(".kit-preview-note").innerText(),"部分零件已换成你手上的颜色");
      if(screen==="detail")await page.screenshot({path:path.join(dir,"detail-assigned.png")});
      await toggle.click();assert.equal(await snapshot(),original);
      if(screen==="done"){
        await page.getByTestId("again").click();await page.getByRole("button",{name:"返回",exact:true}).click();
        assert(await page.getByTestId("again").isVisible());
        const inventory = () => page.evaluate(() => {
          const s=JSON.parse(localStorage.getItem("pinsha-state-v1"));
          return { workId:s.works[0].id, deducted:s.works[0].inventoryDeducted,
            detections:s.consumedDetections, manual:s.consumedAdded };
        });
        await page.getByTestId("again").click();
        await page.getByTestId("again-deduct").click();
        await page.waitForFunction(() => document.body.dataset.screen === "plans");
        const once = await inventory();
        assert.equal(once.deducted,true);
        assert(once.detections.length + once.manual.length > 0);
        await page.evaluate(() => history.back());
        await page.getByTestId("again").click();
        assert(await page.getByTestId("again-deduct").isDisabled(), "revisiting this work cannot deduct its parts again");
        await page.getByTestId("again-keep").click();
        await page.waitForFunction(() => document.body.dataset.screen === "plans");
        assert.deepEqual(await inventory(),once);
      }
    }
    assert.deepEqual(errors,[]);
    return {originalGreenPixels:original,assignedGreenPixels:mine, ...(after&&screen==="done"?{againCanReturn:true,deductionSurvivesHistory:true}:{})};
  }finally{await page.close()}
}

const report={phase,chromium:[]};
const chrome=await launchBrowser();
try{
  for(const [w,h] of [[375,667],[390,844],[1280,800]]) report.chromium.push(await buildCheck(chrome,"chromium",w,h));
  for(const screen of ["detail","done"])report[screen]=await previewCheck(chrome,screen);
  for (const model of ["mosaic-star-8","box-small-solid"]) {
    const {page,errors}=await seededPage(chrome,390,844,"detail",model,0);
    const cards=await page.locator(".kit-size").count();
    (report.metadata??={})[model]=cards;
    if(after) assert.equal(cards,model==="mosaic-star-8"?0:1);
    assert.deepEqual(errors,[]);await page.close();
  }
  if(after){
    const wk=await webkit.launch();
    try{
      report.webkit=[];
      for(const [w,h] of [[375,667],[390,844]]) report.webkit.push(await buildCheck(wk,"webkit",w,h));
    }finally{await wk.close();}
  }
  await writeFile(path.join(dir,"assembly-"+phase+".json"),JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify(report));
}finally{await chrome.close();site.close();}
