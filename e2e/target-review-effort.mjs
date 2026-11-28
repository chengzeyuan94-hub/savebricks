// Replay independent human decisions until the chosen plan either turns green or has no candidate left.
// Servers must be isolated loopback UIs compiled with VITE_API=<own origin>/replay.
// Recognition is served from the unmodified local capture; no inference or network photo upload.
import assert from "node:assert/strict";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { launchBrowser } from "./ui-browser.mjs";

import {root,out,historicalDir,backToHome,rawPath,rawFile,raw,rawById,hash,parts,adaptiveBytes,libraryBytes,library,
  cases,saved,rawId,pickTarget,startTargetReplay} from "./target-review-replay.mjs";

const version=process.argv[2];
assert(["before","after"].includes(version),"Use before (v9-U) or after (cautious review).");
function counts(s) {
  const confirmed = [], uncertain = [], unknown = [];
  for (const d of s.recognition.detections) {
    const edit=s.edits[d.id]??{};
    if(edit.deleted) throw new Error("Unexpected deletion " + d.id);
    const shape=edit.part??(edit.noCandidate?"other":d.part), colour=edit.colour??d.colour;
    if(shape==="other") unknown.push(rawId(d.id));
    else if(d.uncertain && !edit.confirmed && edit.part===undefined) uncertain.push(rawId(d.id));
    else {
      const orig=rawById.get(rawId(d.id));
      confirmed.push({id:orig.id,part:shape,colour,originalShape:orig.part,
        originalRank:orig.candidates.findIndex(c=>c.part===shape)+1,colourChanged:colour!==orig.colour});
    }
  }
  return {usable:confirmed.length,pendingNamed:uncertain.length,unknown:unknown.length,
    unresolved:uncertain.length+unknown.length,confirmed};
}

async function thumbnail(page,name) {
  if (process.argv.includes("--no-photos")) return;
  // The full-viewport capture exists only in RAM. Save an unlabelled reduced UI screenshot.
  const input=await page.screenshot({scale:"css",animations:"disabled"});
  const python=process.env.PYTHON || path.join(root,".venv/bin/python");
  const r=spawnSync(python,["-c",[
    "from PIL import Image", "import io, sys", "im=Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')",
    "im.thumbnail((224,484),Image.Resampling.LANCZOS)", "im.save(sys.stdout.buffer,'WEBP',quality=76,method=6)",
  ].join("\n")],{input,maxBuffer:1024*1024});
  if(r.status!==0) throw new Error(r.stderr?.toString()||"Cannot encode evidence");
  await writeFile(path.join(out,name+".webp"),r.stdout);
}

async function review(browser,version,c,cross=false) {
  const origin=process.env.REVIEW_URL || (version==="before"?"http://127.0.0.1:5486":"http://127.0.0.1:5487");
  const {page,context,assertIsolated}=await startTargetReplay(browser,{origin,target:c});
  const el=k=>page.getByTestId(k);
  try{
    const before=await saved(page);
    const beforeCounts=counts(before);
    // The app adds only photo identity to detections; every recognizer payload field must survive.
    for(const det of before.recognition.detections){
      const {photoId,id,...body}=det;
      assert.deepEqual({id:rawId(id),...body},rawById.get(rawId(id)));assert(photoId);
    }
    assert.deepEqual([beforeCounts.usable,beforeCounts.pendingNamed,beforeCounts.unknown],[0,19,68]);
    const start=await page.evaluate(()=>window.reviewClicks.length);
    const initial=await el("target-result").innerText();
    const measured=await walk(page,c,{capture:!cross});
    const actions=await page.evaluate(start=>window.reviewClicks.slice(start),start);
    const state=await saved(page);
    assert.deepEqual(state.recognition,before.recognition);
    assert.equal(state.added.length,0);
    assertIsolated();
    const after=counts(state);
    const acceptedInput=measured.events.flatMap(event=>event.accepted??[]).sort();
    assert.deepEqual(after.confirmed.map(item=>item.id).sort(),acceptedInput,"Inventory must contain only deliberately accepted detections");
    const audit=inventoryAudit(after.confirmed);
    for(const entry of after.confirmed){
      const answer=decision(entry.id);
      assert(answer.part===entry.part && (answer.colour===undefined || answer.colour===entry.colour));
    }
    assert.equal(audit.wrong.length+audit.ambiguous.length+audit.unreviewed.length,0);
    const ready=await el("target-result").locator(".brick-badge-ready").count()>0;
    if(!ready) assert.doesNotMatch(await el("target-action").innerText(),/先确认|核对/,"Honest review still has a next action");
    assert.equal(measured.events.some(event=>event.outcome==="unreviewed" && event.accepted?.length),false);
    if(cross){
      const transitions=[];
      const rejectedBefore=Object.keys(state.edits).filter(key=>state.edits[key].noCandidate).map(rawId);
      if(!formal.available) assert(rejectedBefore.length>0 && after.usable>0);
      if(!after.usable) return {start:c.id,reason:"当次标签下可用库存为零，首页没有复用入口",transitions:[]};
      await page.reload();await el("target-result").waitFor();
      let prior=await saved(page);
      assert.deepEqual(prior.edits,state.edits);
      for(const other of [cases[2],cases[1]]){
        const previousDecisions=new Set(Object.keys(prior.edits).map(rawId));
        await backToHome(page);await pickTarget(page,other,false);await el("target-result").waitFor();
        assert.equal(await el("target-result").getAttribute("data-plan"),other.id);
        const nextRun=await walk(page,other,{capture:false,forbidden:previousDecisions});
        const next=await saved(page);
        assert.deepEqual(next.recognition,state.recognition);
        for(const [id,edit] of Object.entries(prior.edits))assert.deepEqual(next.edits[id],edit);
        const check=inventoryAudit(counts(next).confirmed);
        assert.equal(check.wrong.length+check.unreviewed.length+check.ambiguous.length,0);
        transitions.push({to:other.id,decisionsCarried:[...previousDecisions],presented:nextRun.presented,
          confirmed:counts(next).confirmed.map(item=>({id:item.id,part:item.part})),
          rejected:Object.entries(next.edits).filter(([,e])=>e.noCandidate).map(([id])=>rawId(id))});
        prior=next;
      }
      assertIsolated();
      return {start:c.id,reloadPreserved:true,initialRejected:rejectedBefore,transitions};
    }
    const final=await el("target-result").innerText();
    const inventoryUI=await verifyInventoryUI(page,after);
    return {id:c.id,name:library.find(model=>model.id===c.id).name,initial,final,inventoryUI,
      green:ready,clicks:actions.length,actions,...measured,before:beforeCounts,after,audit,
      wrongInGreen:ready?audit.wrong.length:0,wrongInInventory:audit.wrong.length};
  }catch(error){
    console.error(version,c.id,(await page.locator("body").innerText().catch(()=>"")).slice(0,650));
    throw error;
  }finally{await context.close();}
}

const userReview=JSON.parse(await readFile(path.join(root,"e2e/fixtures/IMG_7620-shape-review.json"))).detections;
const {loadHomeTruth}=await import("./home-replay-truth.mjs");
const formal=await loadHomeTruth(raw,{root});
const requireFormal=process.argv.includes("--require-formal");
if(requireFormal && !formal.available){
  console.error("正式家庭标签尚不可用（"+formal.reason+"），已退出。未运行目测替代验收。");
  process.exit(2);
}
const completeDelivery=formal.available && (formal.coverage.complete || formal.coverage.byStatus.unreviewed===0);
const analysisSource=formal.available?(completeDelivery?"formal":"formal-partial")+"-"+formal.source.sha256.slice(0,12):"honest";
function decision(id){
  if(formal.available){
    const label=formal.byDetection.get(id);
    return label?{...label,source:"正式家庭标签"}:{status:"unreviewed",source:"正式标签未覆盖"};
  }
  const reviewed=userReview[id];
  return reviewed?{...reviewed,source:"用户复审"}:{status:"unreviewed",source:"未评审"};
}
function inventoryAudit(items){
  const result={supported:[],wrong:[],ambiguous:[],unreviewed:[]};
  for(const item of items){
    const truth=decision(item.id);
    const bin=truth.status==="unreviewed"?"unreviewed":truth.status==="ambiguous"?"ambiguous"
      :truth.status==="piece" && truth.part===item.part && (truth.colour===undefined || truth.colour===item.colour)?"supported":"wrong";
    result[bin].push({id:item.id,part:item.part,expected:truth.part??truth.status});
  }
  return result;
}
const historical=JSON.parse(await readFile(path.join(historicalDir,"new.json")));
const historicalAllAccept=historical.result.map(run=>({id:run.id,clicks:run.clicks,pieces:run.after.usable,
  green:true,audit:inventoryAudit(run.after.confirmed)}));
const contourIds=new Map(raw.detections.map(d=>[d.polygon.map(p=>p.join(",")).join(" "),d.id]));
const colours=JSON.parse(await readFile(path.join(root,"web/public/catalog/colours.json"))).colours;
const colourText=code=>{const name=colours.find(c=>c.code===code)?.name_zh;return name && (name.endsWith("色")?name:name+"色");};
function decodeName(name){
  const match=parts.filter(p=>p.name_zh===name);
  assert.equal(match.length,1,"Expected unique catalogue part: "+name);
  return match[0].id;
}
async function singleId(sheet){
  const single=sheet.getByTestId("single-review");
  if(await single.count())return rawId(await single.getAttribute("data-detection"));
  const points=await sheet.locator(".rv-crop svg.photo polygon.det").first().getAttribute("points");
  const id=contourIds.get(points);
  assert(id,"Legacy crop does not identify an original detection");return id;
}
async function rowsIn(page){
  return Promise.all((await page.getByTestId("review-piece").all()).map(async button=>{
    const id=rawId(await button.getAttribute("data-detection"));
    const got=await button.evaluate(node=>({part:node.dataset.part,colour:node.dataset.colour,
      description:node.closest(".review-group")?.querySelector("h3 > span:not(.thumb)")?.textContent?.trim()??""}));
    const split=got.description.indexOf(" ");
    const part=got.part || decodeName(got.description.slice(split+1));
    const colour=got.colour===undefined?colours.find(c=>colourText(c.code)===got.description.slice(0,split))?.code:Number(got.colour);
    return {id,part,colour,button};
  }));
}
function fits(row){
  const answer=decision(row.id);
  return answer.status==="piece" && answer.part===row.part && (answer.colour===undefined || answer.colour===row.colour);
}
async function verifyInventoryUI(page,after){
  // Run after the timing cutoff. This checks the actual stock view, not just stored edit records.
  await page.getByRole("button",{name:"我的零件",exact:true}).click();
  const quantities={ready:after.usable,missing:after.pendingNamed,unknown:after.unknown};
  for(const [tab,total] of Object.entries(quantities)){
    const label=await page.getByTestId("inventory-tab-"+tab).innerText();
    assert.equal(Number(label.match(/(\d+)\s*$/)?.[1]),total);
  }
  const exact=new Map();
  for(const d of after.confirmed){
    const name=parts.find(p=>p.id===d.part).name_zh;
    const key=name+"|"+colourText(d.colour);
    exact.set(key,(exact.get(key)??0)+1);
  }
  const rows=await page.getByTestId("inventory-item").evaluateAll(items=>items.map(node=>({
    key:node.querySelector(".rv-stock-part b").textContent+"|"+node.querySelector(".rv-stock-part small").textContent,
    count:Number(node.querySelector(".rv-count-controls b").textContent),
  })));
  assert.deepEqual(Object.fromEntries(rows.map(row=>[row.key,row.count])),Object.fromEntries(exact));
  return {quantities,rows};
}
async function inspectBallot(sheet,rawDetection,guesses){
  const rawParts=rawDetection.candidates?.length?rawDetection.candidates.slice(0,3).map(c=>c.part):[rawDetection.part];
  assert.deepEqual(guesses,[...new Set(rawParts)].filter(part=>part!=="other"));
  assert.equal(await sheet.getByTestId("confirm-batch").count(),0);
  const buttons=await sheet.getByTestId("target-candidate").evaluateAll(nodes=>nodes.map(node=>{
    const r=node.getBoundingClientRect(),css=getComputedStyle(node);
    return {width:r.width,height:r.height,background:css.backgroundColor,weight:css.fontWeight,border:css.borderColor,
      pressed:node.getAttribute("aria-pressed"),selected:node.getAttribute("aria-selected"),
      emphasis:node.matches(".selected,.on,.active,[data-selected=true]")};
  }));
  for(const item of buttons){
    assert(Math.abs(item.width-buttons[0].width)<1 && Math.abs(item.height-buttons[0].height)<1,"Unequal ballot buttons");
    assert.deepEqual([item.background,item.weight,item.border],[buttons[0].background,buttons[0].weight,buttons[0].border]);
    assert(!item.emphasis && item.pressed!=="true" && item.selected!=="true","Preselected shape candidate");
  }
  return buttons.map(({width,height})=>[Math.round(width),Math.round(height)]);
}
async function waitPhoto(sheet){
  await sheet.locator("svg.photo image").first().evaluate(async node=>{
    const img=new Image();img.src=node.getAttribute("href");await img.decode();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
}
async function walk(page,c,{capture=true,forbidden=new Set()}={}){
  const el=name=>page.getByTestId(name),sheet=el("confirm-part-sheet"),events=[];
  let screens=0,singleChecks=0,batchAccepts=0,groupScreens=0,sheetOpens=0;
  const presented=new Set();
  const see=id=>{assert(!forbidden.has(id),"Previously decided object was offered: "+id);presented.add(id);};
  const handled=new Set();
  if(!/确认|核对/.test(await el("target-action").innerText())) return {events,reviewRounds:screens,singleChecks,batchAccepts,sheetOpens,ballotScreens:groupScreens+singleChecks,presented:[...presented]};
  await el("target-action").click();await sheet.waitFor();sheetOpens++;
  if (version === "after") await sheet.locator('[data-testid="review-piece"],[data-testid="single-review"]').first().waitFor();
  while(await sheet.count()){
    if (await sheet.evaluate(node => !!node.closest("[data-closing]")).catch(() => true)) {
      await sheet.waitFor({state:"detached"}); break;
    }
    assert(screens++<raw.detections.length*3,"Review failed to terminate");
    const rows=await rowsIn(page);
    rows.forEach(row=>{
      see(row.id);
      if(version==="after"){
        const original=rawById.get(row.id),first=original.candidates[0];
        assert.equal(row.part,first.part,"Only the original top guess can be batched");
        assert(Number.isFinite(first.score) && first.score>=0.05,"Low-shape-score item in batch");
        assert.equal(row.colour,original.colour,"Batch colour must match photograph's first colour");
      }
    });
    if(capture && screens===1){
      await waitPhoto(sheet);
      // Larger contextual crops push some thumbnails below the lazy-loading area.
      // Expose and decode every thumbnail, then capture the original top of the sheet.
      for (const thumb of await sheet.locator(".thumb").all()) {
        await thumb.scrollIntoViewIfNeeded();
        await thumb.locator("img").evaluate(img => img.decode());
      }
      await sheet.locator(".sheet-body").evaluate(node => node.scrollTo(0,0));
      await thumbnail(page,analysisSource+"-"+version+"-"+c.id+"-review");
    }
    if(rows.length){
      groupScreens++;
      const wrong=rows.find(row=>!fits(row));
      if(wrong){
        const rejection=page.locator('[data-testid="reject-piece"][data-detection$=":'+wrong.id+'"]');
        const answer=decision(wrong.id);
        if (answer.status!=="piece" && await rejection.count()) {
          assert(!handled.has(wrong.id));handled.add(wrong.id);
          await rejection.click();
          events.push({id:wrong.id,outcome:answer.status,source:answer.source,accepted:[],directReject:true});
          continue;
        }
        await wrong.button.click();
      }
      else{
        const ids=rows.map(r=>r.id);
        for(const id of ids){assert(!handled.has(id));handled.add(id);}
        await el("confirm-batch").click();batchAccepts++;
        events.push({outcome:"verified-batch",accepted:ids,choices:rows.map(({id,part,colour})=>({id,part,colour}))});
        continue;
      }
    }
    const id=await singleId(sheet),truth=decision(id);see(id);
    assert(!handled.has(id),"Repeated physical detection "+id);
    handled.add(id);singleChecks++;
    const buttons=await sheet.getByTestId("target-candidate").all();
    const guesses=await Promise.all(buttons.map(async b=>(await b.getAttribute("data-part"))||decodeName(await b.locator("b").innerText())));
    const buttonSizes=version==="after"?await inspectBallot(sheet,rawById.get(id),guesses):undefined;
    if(capture && version==="after" && c.id==="base-a-frame" && ["d17","d30"].includes(id)){
      await waitPhoto(sheet);
      await page.waitForFunction(()=>[...document.querySelectorAll('[data-testid="target-candidate"] .thumb')].every(thumb=>thumb.querySelector("img")?.naturalWidth>0));
      await thumbnail(page,analysisSource+"-after-"+id+"-ballot");
    }
    const index=truth.status==="piece"?guesses.indexOf(truth.part):-1;
    let colourSelectable=true;
    if(index>=0 && truth.colour!==undefined){
      const swatch=sheet.getByRole("button",{name:colourText(truth.colour),exact:true});
      if(await swatch.count()){
        if(await swatch.getAttribute("aria-pressed")!=="true")await swatch.click();
      }else{
        colourSelectable=(await buttons[index].locator("small").innerText()).includes(colourText(truth.colour));
      }
    }
    if(index>=0 && colourSelectable){
      await buttons[index].click();
      events.push({id,source:truth.source,outcome:index===0?"accept-visible":"correct-visible",choices:guesses,buttonSizes,accepted:[id],selected:truth.part});
    }else{
      await sheet.getByTestId("target-none").click();
      events.push({id,source:truth.source,outcome:truth.status==="piece"?"reviewed-shape-or-colour-unavailable":truth.status,
        choices:guesses,buttonSizes,expected:truth.part,accepted:[]});
    }
  }
  if(capture) await thumbnail(page,analysisSource+"-"+version+"-"+c.id+"-result");
  return {events,reviewRounds:screens,singleChecks,batchAccepts,sheetOpens,ballotScreens:groupScreens+singleChecks,presented:[...presented]};
}
async function publishCurrent(report,name){
  if(version!=="after" || out!==historicalDir)return;
  const coverage=formal.coverage;
  const provenance=formal.available
    ? "正式标注文件 "+formal.source.file+"，SHA-256 "+formal.source.sha256+"。共 "+coverage.annotations+" 个手标实例，"+coverage.matchedOneToOne+" 个一对一匹配。"+report.unreviewed+" 个检测仍未评审。"
    : "当前使用用户独立复审的 "+report.userReviewed+" 个框。原始 87 框中其余 "+report.unreviewed+" 个标为未评审。本次尚无正式家庭标签。";
  const total=report.result.reduce((sum,r)=>sum+r.clicks,0);
  const wrong=report.result.reduce((sum,r)=>sum+r.wrongInGreen,0);
  const stored=report.result.reduce((sum,r)=>sum+r.after.usable,0);
  const wrongStored=report.result.reduce((sum,r)=>sum+r.wrongInInventory,0);
  const lines=[
    "# 当前目标确认验收","",provenance,"",
    "三个目标共 "+total+" 次诚实点击，错误入绿 "+wrong+" 次。独立核对了所有三次运行的 "+stored+" 次入库，错误 "+wrongStored+" 次。",
    "","| 图纸 | 诚实点击 | 错件进入绿态 | 错件 / 全部入库 | 终态 |","| --- | ---: | ---: | ---: | --- |",
    ...report.result.map(r=>"| "+r.name+" | "+r.clicks+" | "+r.wrongInGreen+" | "+r.wrongInInventory+" / "+r.after.usable+" | "+(r.green?"能拼":r.final.match(/还差 ?\d+ ?块/)?.[0]??"缺件")+" |"),
    "","[逐次点击、库存核查与来源覆盖]("+name+") · [测量口径和历史对照](README.md)","",
  ];
  const file=path.join(out,"current.md");
  if(!formal.available){
    try{await writeFile(file,lines.join("\n"),{flag:"wx"});}catch(error){if(error.code!=="EEXIST")throw error;}
    return;
  }
  if(!completeDelivery){
    console.error("正式标签未覆盖整张照片。部分明细已保存，当前验收入口保留。");
    if(requireFormal)process.exitCode=2;
    return;
  }
  const temp=file+".tmp-"+process.pid;
  await writeFile(temp,lines.join("\n"));await rename(temp,file);
}
await mkdir(out,{recursive:true});
const browser=await launchBrowser();
try{
  const result=[];
  for(const c of cases){
    const run=await review(browser,version,c);result.push(run);
    console.log(c.id,{clicks:run.clicks,usable:run.after.usable,green:run.green,wrong:run.wrongInInventory});
  }
  const crossTarget=version==="after"?await review(browser,version,cases[0],true):undefined;
  const labelsInUse=raw.detections.map(d=>({id:d.id,...decision(d.id)}));
  const name=analysisSource+"-"+version+".json";
  const report={
    version,browser:browser.version(),rawSHA256:hash(rawFile),librarySHA256:hash(libraryBytes),adaptiveSHA256:hash(adaptiveBytes),
    source:rawPath,modelCount:library.length,judgementSource:formal.available?"official-home-labels":"user-review",formalLabels:{available:formal.available,reason:formal.reason,coverage:formal.coverage,source:formal.source},
    userReviewed:formal.available?0:Object.keys(userReview).length,unreviewed:labelsInUse.filter(v=>v.status==="unreviewed").length,
    historicalAllAccept,result,crossTarget,
  };
  const dest=path.join(out,name),temp=dest+".tmp-"+process.pid;
  await writeFile(temp,JSON.stringify(report,null,2)+"\n");await rename(temp,dest);
  await publishCurrent(report,name);
}finally{await browser.close();}
