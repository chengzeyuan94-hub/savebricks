// Generate Phase A visual review artifacts:
// 1. evidence/gen/v10/contact-sheet-a.png (unnamed, numbered-only blind sheet, >= 280px per cell)
// 2. evidence/gen/v10/contact-sheet-a-key.md (answer key + one-line child-recognition self-review)
// 3. evidence/gen/v10/figure-stands-scale.png (true-scale side elevation with 9cm reference figure silhouette)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { catalogue, root } from "../models/src/lib";
import { selectDesigns } from "../models/gen/selection";
import { V10_NEW_MOULDS } from "../core/library-checks";

const outDir = path.join(root, "evidence/gen/v10");
fs.mkdirSync(outDir, { recursive: true });

const SELF_REVIEW: Record<string, string> = {
  "figstand-desk-garden-m": "扁平光面展示台加一圈防滑木围栏和白色小拱门，一眼是能放手办的小花园底座。",
  "figstand-desk-stage-l": "宽大白色光面舞台配一圈防滑黑边和双侧射灯，一眼是大号手办舞台底座。",
  "figstand-desk-terrace-m": "暖木色光面平台加后排矮栏杆与小花装饰，一眼是给公仔站的木露台底座。",
  "figstand-fridge-bracket-m": "背后厚墙配底部双斜撑的蓝灰光面托台，一眼是贴冰箱的承托架底座。",
  "v10-crab": "白色眼柄顶着一对黑眼珠，前伸两只张开的红钳子和橘色蟹腿，孩子一眼会说小螃蟹。",
  "v10-lantern": "圆润饱满的大红灯身配金色上下收口和红半球顶盖，孩子一眼会说红灯笼。",
  "v10-panda": "黑白分明的坐姿身形、带眼珠的黑眼圈、圆黑耳朵与黑脚掌，孩子一眼会说小熊猫。",
  "v10-cat": "橘白坐姿小猫配双大眼、粉鼻尖、尖三角耳与高翘白尖尾巴，孩子一眼会说小橘猫。",
  "v10-fish": "蓝水面上立着橘白相间的流线小鱼，配清晰鱼眼和分叉鱼尾，孩子一眼会说小丑鱼。",
  "v10-jellyfish": "粉色圆弧伞盖悬在垂坠触手和浅蓝水面上方，孩子一眼会说小水母。",
  "v10-witch-hat": "宽黑帽檐托起高尖黑锥帽顶并配金带帽扣，孩子一眼会说女巫帽。",
  "v10-pizza-slice": "三角形金黄芝士披萨角带棕饼边、红香肠圆片与绿叶，孩子一眼会说披萨。",
  "v10-ufo": "灰银飞碟盘顶着亮绿玻璃舱盖、彩色绕灯与底部蓝色光束，孩子一眼会说外星飞碟。",
  "v10-retro-tv": "棕色木壳老电视带发光青蓝屏幕、红色按钮、顶栏栅与兔耳天线，孩子一眼会说电视机。",
  "v10-sushi": "黑色寿司托盘上白饭团盖橘色三文鱼与黑海苔带，旁配芥末姜片，孩子一眼会说寿司。",
  "v10-bday-crown": "红色垫座上立着四角高尖金色皇冠，镶嵌红蓝粉彩色宝石，孩子一眼会说皇冠。",
  "v10-saturn": "黑色太空支架托起带宽大金色星环和光滑圆顶的橘色星球，孩子一眼会说土星。",
  "v10-train": "红黑复古车头带驾驶室、烟囱、黄色车头灯和排障器，孩子一眼会说小火车。",
  "v10-xylophone": "木色琴架上排着由红到蓝的彩虹色渐变音条和红头琴槌，孩子一眼会说小木琴。",
  "v10-trophy": "黑色底座上托起上宽下窄的金色奖杯杯身，孩子一眼会说金奖杯。",
};

const { selected } = selectDesigns(catalogue, "F");
const phaseA = selected.filter(r => r.candidate.series === "F");
if (phaseA.length !== 20) throw new Error(`Expected 20 Phase A models, got ${phaseA.length}`);

// Write answer key markdown
const keyLines: string[] = [
  "# 阶段 A 盲看样张答案表（`contact-sheet-a.png`）",
  "",
  "> 配合 `evidence/gen/v10/contact-sheet-a.png` 使用。先仅看编号盲猜，再对照本表核对。",
  "",
  "| 编号 | 图纸 ID | 名称 | 主题 | 件数 | 步数 | 使用的新模具（≤4 件） | 自审（孩子不看名字会说它是什么） |",
  "|---|---|---|---|---:|---:|---|---|",
];

for (const [i, { candidate, stats }] of phaseA.entries()) {
  const num = String(i + 1).padStart(2, "0");
  const m = candidate.model;
  const newCounts = new Map<string, number>();
  for (const pl of m.steps.flat()) {
    if (V10_NEW_MOULDS.has(pl.part)) newCounts.set(pl.part, (newCounts.get(pl.part) ?? 0) + 1);
  }
  const newDesc = newCounts.size
    ? [...newCounts.entries()].map(([id, n]) => `\`${id}\`×${n}`).join("、")
    : "无（纯 41 类）";
  const note = SELF_REVIEW[m.id] ?? "";
  keyLines.push(`| ${num} | \`${m.id}\` | ${m.name} | ${m.theme} | ${stats.pieces} | ${stats.steps} | ${newDesc} | ${note} |`);
}
fs.writeFileSync(path.join(outDir, "contact-sheet-a-key.md"), keyLines.join("\n") + "\n");

const server = await createServer({
  root,
  cacheDir: path.join(root, ".tmp/vite-v10-sheets"),
  publicDir: path.join(root, "web/public"),
  resolve: { alias: { "@core": path.join(root, "core") } },
  configFile: false,
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
});
await server.listen();

try {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    // 1. Render unnamed, numbered-only blind contact sheet (5x4, each cell 310x310, image 288x288 >= 256px)
    const page1 = await browser.newPage({ viewport: { width: 1660, height: 1420 }, deviceScaleFactor: 1 });
    const cellsHtml = phaseA.map((r, i) => {
      const num = String(i + 1).padStart(2, "0");
      const id = r.candidate.model.id;
      const imgPath = path.join(root, "web/public/library", id, id + ".png");
      const b64 = fs.readFileSync(imgPath).toString("base64");
      return `<div class="cell"><span class="badge">${num}</span><img src="data:image/png;base64,${b64}" /></div>`;
    }).join("");

    await page1.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { background: #f7f8fa; font-family: "PingFang SC", -apple-system, sans-serif; padding: 28px; width: 1640px; }
      header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 18px; color: #1f2933; }
      header h1 { font-size: 22px; font-weight: 700; }
      header span { font-size: 14px; color: #52606d; }
      .grid { display: grid; grid-template-columns: repeat(5, 304px); gap: 16px; }
      .cell { position: relative; width: 304px; height: 304px; background: #ffffff; border: 1px solid #d9e2ec; border-radius: 12px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
      .cell img { width: 288px; height: 288px; object-fit: contain; display: block; }
      .badge { position: absolute; top: 10px; left: 10px; background: #1f2933; color: #ffffff; font-size: 16px; font-weight: 700; padding: 3px 9px; border-radius: 7px; letter-spacing: 0.5px; }
    </style></head><body>
      <header>
        <h1>阶段 A 盲看样张（20 张 · 仅编号）</h1>
        <span>单格渲染 288 × 288 px · 答案见 contact-sheet-a-key.md</span>
      </header>
      <div class="grid">${cellsHtml}</div>
    </body></html>`);
    await page1.waitForTimeout(200);
    await page1.locator("body").screenshot({ path: path.join(outDir, "contact-sheet-a.png") });
    await page1.close();

    // 2. Render true-scale side elevation for the 4 figure stands with a 9.0 cm reference figure silhouette
    const stands = phaseA.filter(r => r.candidate.model.id.startsWith("figstand-"));
    const standPayloads = stands.map(r => {
      const c = r.candidate;
      if (c.category !== "base" && c.category !== "display") throw new Error("expected stand candidate");
      const fp = c.figureFootprintCm!;
      const isFridge = c.category === "base";
      const flat = c.model.steps.flat();
      const deckTiles = flat.filter(pl => catalogue.parts.get(pl.part)?.kind === "tile");
      const deckTopLayers = deckTiles.length
        ? Math.min(...deckTiles.map(pl => pl.layer + 1))
        : (isFridge ? 8 : 2);
      const magnetHeightCm = c.category === "base"
        ? Number(((c.magnet.heightPlates * 0.32)).toFixed(1))
        : 0;
      const magnetBottomCm = c.category === "base"
        ? Number(((c.magnet.layer * 0.32)).toFixed(1))
        : 0;
      return {
        id: c.model.id,
        name: c.model.name,
        pieces: r.stats.pieces,
        steps: r.stats.steps,
        widthStuds: c.width,
        depthStuds: c.depth,
        fpWidthCm: fp.width,
        fpDepthCm: fp.depth,
        clearanceCm: c.figureClearanceCm ?? 10.5,
        isFridge,
        deckTopLayers,
        magnetHeightCm,
        magnetBottomCm,
        model: c.model,
      };
    });

    const page2 = await browser.newPage({ viewport: { width: 1760, height: 820 }, deviceScaleFactor: 2 });
    const baseUrl = server.resolvedUrls!.local[0];
    await page2.goto(baseUrl + "render/model-review.html");
    await page2.evaluate("window.__name = (f) => f");
    const sideHtml = await page2.evaluate(async (standsData) => {
      const threeUrl = "/node_modules/three/build/three.module.js";
      const geomUrl = "/core/geometry.ts";
      const THREE = await import(/* @vite-ignore */ threeUrl);
      const { ldrawTransform } = await import(/* @vite-ignore */ geomUrl);
      const parts = (await (await fetch("/catalog/parts.json")).json()).parts;
      const colours = (await (await fetch("/catalog/colours.json")).json()).colours;
      const index = (await (await fetch("/web/public/meshes/index.json")).json()).parts;
      const partMap = new Map(parts.map((p: any) => [p.id, p]));
      const colourMap = new Map(colours.map((c: any) => [c.code, c]));
      const geoCache = new Map<string, any>();

      async function getGeo(id: string) {
        if (geoCache.has(id)) return geoCache.get(id);
        const info = index[id];
        const buf = await (await fetch("/web/public/meshes/" + info.file)).arrayBuffer();
        const f = new Float32Array(buf);
        const tn = info.tris * 9;
        const tri = new THREE.BufferGeometry();
        tri.setAttribute("position", new THREE.BufferAttribute(f.subarray(0, tn), 3));
        tri.computeVertexNormals();
        if (info.fixed.length) {
          let cursor = 0;
          const sorted = [...info.fixed].sort((a: any, b: any) => a.start - b.start);
          for (const [idx, fx] of sorted.entries()) {
            const start = fx.start * 3;
            const count = fx.count * 3;
            if (start > cursor) tri.addGroup(cursor, start - cursor, 0);
            tri.addGroup(start, count, idx + 1);
            cursor = start + count;
          }
          if (cursor < info.tris * 3) tri.addGroup(cursor, info.tris * 3 - cursor, 0);
        }
        const edge = new THREE.BufferGeometry();
        edge.setAttribute("position", new THREE.BufferAttribute(f.subarray(tn, tn + info.edges * 6), 3));
        const res = { tri, edge, info };
        geoCache.set(id, res);
        return res;
      }

      // Common physical scale across all 4 cards so proportions are directly comparable!
      // View window in LDU (1 LDU = 0.4 mm, 1 cm = 25 LDU):
      // Width: 325 LDU (13.0 cm), Height: 380 LDU (15.2 cm) -> 1 cm = 29 px -> 377 x 441 px canvas
      const pxPerCm = 29;
      const lduPerCm = 25;
      const viewWcm = 13.0;
      const viewHcm = 15.2;
      const canvasW = Math.round(viewWcm * pxPerCm);
      const canvasH = Math.round(viewHcm * pxPerCm);
      const halfW = (viewWcm * lduPerCm) / 2;
      const halfH = (viewHcm * lduPerCm) / 2;

      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
      renderer.setPixelRatio(2);
      renderer.setSize(canvasW, canvasH);
      renderer.setClearColor(0xffffff, 0);

      const results: { id: string; dataUrl: string; groundYpx: number; deckTopYpx: number; deckCenterXpx: number; maxZXpx: number; standHeightCm: number; standDepthCm: number }[] = [];

      for (const s of standsData) {
        const root = new THREE.Group();
        root.rotation.x = Math.PI; // LDraw (-Y up, +Z back) -> Three (+Y up, -Z back)
        for (const pl of s.model.steps.flat()) {
          const pd: any = partMap.get(pl.part);
          const g = await getGeo(pl.part);
          const code = pl.colour === "any" ? 71 : pl.colour;
          const col: any = colourMap.get(code);
          const { pos, matrix: m } = ldrawTransform(pd, pl);
          const mat4 = new THREE.Matrix4().set(m[0], m[1], m[2], pos[0], m[3], m[4], m[5], pos[1], m[6], m[7], m[8], pos[2], 0, 0, 0, 1);
          const grp = new THREE.Group();
          grp.matrixAutoUpdate = false;
          grp.matrix.copy(mat4);
          const matFor = (c: number) => {
            const mc: any = colourMap.get(c) ?? col;
            return new THREE.MeshStandardMaterial({
              color: new THREE.Color(mc.rgb), roughness: 0.55, metalness: 0, side: THREE.DoubleSide,
              polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
            });
          };
          const mats = g.info.fixed.length ? [matFor(code), ...g.info.fixed.map((fx: any) => matFor(fx.colour))] : matFor(code);
          grp.add(new THREE.Mesh(g.tri, mats));
          grp.add(new THREE.LineSegments(g.edge, new THREE.LineBasicMaterial({ color: code === 0 || code === 70 ? 0x9a9a9a : 0x111111 })));
          root.add(grp);
        }

        const scene = new THREE.Scene();
        scene.add(root);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a96, 1.85));
        const dl = new THREE.DirectionalLight(0xffffff, 1.25);
        dl.position.set(450, 500, 300);
        scene.add(dl);
        root.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(root);
        // After rotation.x = PI:
        // Three X = LDraw X, Three Y = -LDraw Y (up), Three Z = -LDraw Z (so front z=0 is Three Z=0, back z=depth is Three Z=-depth*20)
        // Looking from +X towards -X: right on screen is -Three Z (= +LDraw Z, i.e., back wall / fridge wall on the RIGHT!)
        // Left on screen is +Three Z (= LDraw Z=0, i.e., front edge on the LEFT!).
        const cx = (box.min.x + box.max.x) / 2;
        const cz = (box.min.z + box.max.z) / 2;
        const bottomY = box.min.y; // y=0 in LDraw ground
        // Place ground at 1.2 cm above bottom of canvas!
        const camCenterY = bottomY + (viewHcm / 2 - 1.2) * lduPerCm;
        const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 1, 4000);
        // Slight 6-degree elevation + exact side look from +X so brick depth is readable while vertical scale stays >99% true
        cam.position.set(cx + 900, camCenterY, cz);
        cam.up.set(0, 1, 0);
        cam.lookAt(cx, camCenterY, cz);
        renderer.render(scene, cam);

        const groundYpx = canvasH - 1.2 * pxPerCm;
        const deckTopCm = s.deckTopLayers * 0.32;
        const deckTopYpx = groundYpx - deckTopCm * pxPerCm;
        // Standing deck spans LDraw Z from 1 stud (front rim) to (1 + fpDepthCm/0.8) studs
        const deckCenterLduZ = (1 + (s.fpDepthCm / 0.8) / 2) * 20;
        const modelCenterLduZ = -cz; // since Three Z = -LDraw Z
        const deckCenterXpx = canvasW / 2 + ((deckCenterLduZ - modelCenterLduZ) / lduPerCm) * pxPerCm;
        const maxZLdu = s.depthStuds * 20;
        const maxZXpx = canvasW / 2 + ((maxZLdu - modelCenterLduZ) / lduPerCm) * pxPerCm;

        results.push({
          id: s.id,
          dataUrl: renderer.domElement.toDataURL("image/png"),
          groundYpx,
          deckTopYpx,
          deckCenterXpx,
          maxZXpx,
          standHeightCm: Number(((box.max.y - box.min.y) / lduPerCm).toFixed(1)),
          standDepthCm: Number((s.depthStuds * 0.8).toFixed(1)),
        });
      }
      return { results, pxPerCm, canvasW, canvasH };
    }, standPayloads);

    // Compose the 4-panel true-scale side-view sheet with crisp SVG dimension overlays & 9cm figure silhouette
    const panels = standPayloads.map((s, idx) => {
      const r = sideHtml.results[idx];
      const pxPerCm = sideHtml.pxPerCm;
      const figH = 9.0 * pxPerCm;   // 9.0 cm = 288 px
      const figW = 4.2 * pxPerCm;   // ~4.2 cm blind-box figure depth profile
      const clearY = r.deckTopYpx - s.clearanceCm * pxPerCm;
      const figBaseY = r.deckTopYpx;
      const figX = r.deckCenterXpx;
      const deckWpx = s.fpDepthCm * pxPerCm;
      const deckLeftX = figX - deckWpx / 2;
      const deckRightX = figX + deckWpx / 2;

      // Cute stylized 9.0cm blind-box figure side-view silhouette (rounded big head + chibi torso + flat base feet)
      const headR = figH * 0.25;
      const headCy = figBaseY - figH + headR;
      const bodyTop = headCy + headR * 0.82;
      const bodyH = figBaseY - bodyTop;
      const fridgeWallSvg = s.isFridge ? `
        <rect x="${r.maxZXpx}" y="18" width="22" height="${sideHtml.canvasH - 28}" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.5"/>
        <text x="${r.maxZXpx + 11}" y="135" text-anchor="middle" font-size="11" fill="#475569" writing-mode="tb">冰箱门面板</text>
        <rect x="${r.maxZXpx - 4}" y="${r.groundYpx - (s.magnetBottomCm + s.magnetHeightCm) * pxPerCm}" width="5" height="${s.magnetHeightCm * pxPerCm}" fill="#dc2626" rx="1"/>
        <rect x="${r.maxZXpx - 108}" y="${r.groundYpx - 26}" width="92" height="18" rx="4" fill="rgba(255,255,255,0.95)" stroke="#fca5a5" stroke-width="1"/>
        <text x="${r.maxZXpx - 62}" y="${r.groundYpx - 13}" text-anchor="middle" font-size="10" font-weight="700" fill="#dc2626">磁贴高 ${s.magnetHeightCm}cm</text>
      ` : "";

      const badge = s.isFridge
        ? `<span class="tag tag-warn">冰箱贴斜撑 · 承重待验证</span>`
        : `<span class="tag tag-ok">桌面底座 · ${s.fpWidthCm >= 8 ? "大号" : "中号"}</span>`;

      return `<div class="card">
        <div class="head">
          <div>
            <h2>${s.name}</h2>
            <p class="sub">${s.pieces} 件 · ${s.steps} 步 · 净面 ${s.fpWidthCm} × ${s.fpDepthCm} cm · 净空 ≥${s.clearanceCm} cm</p>
          </div>
          ${badge}
        </div>
        <div class="stage" style="width:${sideHtml.canvasW}px;height:${sideHtml.canvasH}px;">
          <img class="model" src="${r.dataUrl}" width="${sideHtml.canvasW}" height="${sideHtml.canvasH}" />
          <svg class="overlay" viewBox="0 0 ${sideHtml.canvasW} ${sideHtml.canvasH}" width="${sideHtml.canvasW}" height="${sideHtml.canvasH}">
            <!-- Ground line -->
            <line x1="12" y1="${r.groundYpx}" x2="${sideHtml.canvasW - 12}" y2="${r.groundYpx}" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="4 3"/>
            <text x="14" y="${r.groundYpx + 13}" font-size="10" fill="#64748b">${s.isFridge ? "底部悬空参考线" : "桌面基准面"}</text>

            <!-- Fridge door wall if applicable -->
            ${fridgeWallSvg}

            <!-- 10.5 cm vertical clearance dashed ceiling line -->
            <line x1="14" y1="${clearY}" x2="${sideHtml.canvasW - 14}" y2="${clearY}" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="6 4"/>
            <text x="16" y="${clearY - 5}" font-size="11" font-weight="600" fill="#0369a1">净空上限 ${s.clearanceCm} cm（上方无遮挡）</text>

            <!-- 9.0 cm Blind-Box Reference Figure Silhouette -->
            <g opacity="0.90">
              <path d="M ${figX - figW * 0.28} ${bodyTop}
                       Q ${figX - figW * 0.44} ${bodyTop + bodyH * 0.55} ${figX - figW * 0.34} ${figBaseY - 4}
                       L ${figX - figW * 0.34} ${figBaseY}
                       L ${figX + figW * 0.34} ${figBaseY}
                       L ${figX + figW * 0.34} ${figBaseY - 4}
                       Q ${figX + figW * 0.44} ${bodyTop + bodyH * 0.55} ${figX + figW * 0.28} ${bodyTop} Z"
                    fill="rgba(14, 165, 233, 0.20)" stroke="#0284c7" stroke-width="1.8" stroke-dasharray="4 2"/>
              <circle cx="${figX}" cy="${headCy}" r="${headR}" fill="rgba(14, 165, 233, 0.22)" stroke="#0284c7" stroke-width="1.8" stroke-dasharray="4 2"/>
              <circle cx="${figX - headR * 0.68}" cy="${headCy - 4}" r="2.5" fill="#0284c7"/>
              <text x="${figX + 4}" y="${headCy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#0369a1">9 cm 参照手办</text>
              <text x="${figX}" y="${bodyTop + bodyH * 0.55}" text-anchor="middle" font-size="10" fill="#0369a1">（模拟轮廓）</text>
            </g>

            <!-- 9.0 cm height dimension arrow on the left -->
            <line x1="22" y1="${figBaseY}" x2="22" y2="${figBaseY - figH}" stroke="#0f766e" stroke-width="1.5"/>
            <line x1="17" y1="${figBaseY}" x2="27" y2="${figBaseY}" stroke="#0f766e" stroke-width="1.5"/>
            <line x1="17" y1="${figBaseY - figH}" x2="27" y2="${figBaseY - figH}" stroke="#0f766e" stroke-width="1.5"/>
            <text x="28" y="${figBaseY - figH / 2 + 4}" font-size="11" font-weight="700" fill="#0f766e">9.0 cm</text>

            <!-- Clear standing depth bracket under deck -->
            <line x1="${deckLeftX}" y1="${r.groundYpx + 26}" x2="${deckRightX}" y2="${r.groundYpx + 26}" stroke="#d97706" stroke-width="1.8"/>
            <line x1="${deckLeftX}" y1="${r.groundYpx + 21}" x2="${deckLeftX}" y2="${r.groundYpx + 31}" stroke="#d97706" stroke-width="1.8"/>
            <line x1="${deckRightX}" y1="${r.groundYpx + 21}" x2="${deckRightX}" y2="${r.groundYpx + 31}" stroke="#d97706" stroke-width="1.8"/>
            <text x="${figX}" y="${r.groundYpx + 23}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#b45309">净深 ${s.fpDepthCm} cm（平光面 + 0.96 cm 防滑边）</text>
          </svg>
        </div>
        <div class="foot">${s.isFridge ? "安全提示：先用轻的公仔试，确认不掉再放手办（背后磁贴面 ≥ 4×6 凸点，底部双斜撑承托）" : `底座净面 ${s.fpWidthCm}×${s.fpDepthCm} cm · 总深 ${r.standDepthCm} cm · 四面 1 砖高防滑边，由参数化 FIGURE_STAND_SPEC 生成`}</div>
      </div>`;
    }).join("");

    await page2.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { background: #f8fafc; font-family: "PingFang SC", -apple-system, sans-serif; padding: 22px; width: 1720px; color: #1e293b; }
      .top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 14px; }
      .top h1 { font-size: 21px; font-weight: 700; }
      .top span { font-size: 13px; color: #475569; }
      .row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
      .card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
      .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
      .head h2 { font-size: 16px; font-weight: 700; }
      .head .sub { font-size: 11.5px; color: #475569; margin-top: 2px; }
      .tag { font-size: 10.5px; font-weight: 700; padding: 3px 7px; border-radius: 6px; white-space: nowrap; }
      .tag-ok { background: #e0f2fe; color: #0369a1; }
      .tag-warn { background: #fef3c7; color: #b45309; }
      .stage { position: relative; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
      .stage img, .stage svg { position: absolute; top: 0; left: 0; display: block; }
      .foot { font-size: 11px; color: #475569; line-height: 1.45; min-height: 32px; }
    </style></head><body>
      <div class="top">
        <h1>大号手办底座 · 1:1 比例正侧视图（配 9 cm 盲盒手办轮廓）</h1>
        <span>统一比例尺：1 cm = 29 px（正面朝左，背墙/冰箱门在右）</span>
      </div>
      <div class="row">${panels}</div>
    </body></html>`);
    await page2.waitForTimeout(200);
    await page2.locator("body").screenshot({ path: path.join(outDir, "figure-stands-scale.png") });
    await page2.close();
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}

console.log("Generated contact-sheet-a.png, contact-sheet-a-key.md, and figure-stands-scale.png");
