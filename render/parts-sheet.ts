// Parts verification sheet: renders every catalogue part from the mesh pack with three.js,
// marks `top` cells (green, at height h) and `bottom` cells (red, at height 0) and the body box.
// URL params: ?page=0&per=9&cols=3&size=300   (served from the repo root, see shoot-parts-sheet.ts)
import * as THREE from "three";

interface Part {
  id: string; ldraw: string; name_zh: string; kind: string;
  w: number; d: number; h: number;
  cells: number[][]; top: number[][]; bottom: number[][];
  bbox: { minX: number; minZ: number; topY: number };
}
interface MeshInfo { file: string; tris: number; edges: number; bounds: { min: number[]; max: number[] } }

const q = new URLSearchParams(location.search);
const page = Number(q.get("page") ?? 0);
const per = Number(q.get("per") ?? 9);
const cols = Number(q.get("cols") ?? 3);
const size = Number(q.get("size") ?? 300);
const only = q.get("ids")?.split(",");

async function main() {
  const parts: Part[] = (await (await fetch("/catalog/parts.json")).json()).parts;
  const index: Record<string, MeshInfo> = (await (await fetch("/web/public/meshes/index.json")).json()).parts;
  const list = only ? parts.filter((p) => only.includes(p.id)) : parts.slice(page * per, page * per + per);
  const pages = Math.ceil(parts.length / per);
  document.getElementById("title")!.textContent =
    only ? `零件核对表（${list.length} 个）` : `零件核对表 第 ${page + 1}/${pages} 页（共 ${parts.length} 个零件）`;
  document.documentElement.style.setProperty("--cols", String(cols));

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size);
  renderer.setClearColor(0xf4f6f8, 1);

  const grid = document.getElementById("grid")!;
  for (const p of list) {
    const info = index[p.id];
    const buf = await (await fetch(`/web/public/meshes/${info.file}`)).arrayBuffer();
    const f = new Float32Array(buf);
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML =
      `<div class="label">${p.id} ${p.name_zh} · ${p.w}×${p.d}×${p.h}</div>` +
      `<div class="sub">${p.ldraw} · ${p.kind} · 占用 ${p.cells.length} 格 · top ${p.top.length} · bottom ${p.bottom.length} · ${info.tris} 三角形</div>`;
    const views = document.createElement("div");
    views.className = "views";
    card.appendChild(views);
    grid.appendChild(card);
    for (const below of [false, true]) {
      const scene = buildScene(p, f, info, below);
      const cam = makeCamera(p, info, below);
      renderer.render(scene, cam);
      const c = document.createElement("canvas");
      c.width = size; c.height = size;
      c.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
      const wrap = document.createElement("div");
      wrap.appendChild(c);
      const cap = document.createElement("div");
      cap.className = "cap";
      cap.textContent = below ? "底部视角 · 红点 = bottom" : "斜上方视角 · 绿点 = top";
      wrap.appendChild(cap);
      views.appendChild(wrap);
    }
  }
  (window as any).__done = true;
}

function buildScene(p: Part, f: Float32Array, info: MeshInfo, below: boolean): THREE.Scene {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  root.rotation.x = Math.PI; // LDraw (-Y up) -> three.js (+Y up)
  scene.add(root);

  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.BufferAttribute(f.slice(0, info.tris * 9), 3));
  tri.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x9a9da0, roughness: 0.7, metalness: 0, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  root.add(new THREE.Mesh(tri, mat));
  const eg = new THREE.BufferGeometry();
  eg.setAttribute("position", new THREE.BufferAttribute(f.slice(info.tris * 9, info.tris * 9 + info.edges * 6), 3));
  root.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x000000 })));

  // body box + occupied cells (blue)
  const { minX, minZ, topY } = p.bbox;
  const botY = topY + 8 * p.h;
  const blue = new THREE.LineBasicMaterial({ color: 0x2266cc, depthTest: false, transparent: true, opacity: 0.8 });
  const box = new THREE.Box3(new THREE.Vector3(minX, topY, minZ), new THREE.Vector3(minX + 20 * p.w, botY, minZ + 20 * p.d));
  const bh = new THREE.Box3Helper(box, 0x2266cc);
  (bh.material as THREE.LineBasicMaterial).depthTest = false;
  (bh.material as THREE.LineBasicMaterial).transparent = true;
  (bh.material as THREE.LineBasicMaterial).opacity = 0.45;
  bh.renderOrder = 5;
  root.add(bh);
  const cellPts: number[] = [];
  const cy = below ? botY : topY;
  for (const [i, j] of p.cells) {
    const x0 = minX + 20 * i + 2, x1 = x0 + 16, z0 = minZ + 20 * j + 2, z1 = z0 + 16;
    cellPts.push(x0, cy, z0, x1, cy, z0, x1, cy, z0, x1, cy, z1, x1, cy, z1, x0, cy, z1, x0, cy, z1, x0, cy, z0);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute("position", new THREE.Float32BufferAttribute(cellPts, 3));
  const cl = new THREE.LineSegments(cg, blue);
  cl.renderOrder = 6;
  root.add(cl);

  // dots
  const dotGeo = new THREE.SphereGeometry(3.6, 16, 12);
  const cellsToMark = below ? p.bottom : p.top;
  const dm = new THREE.MeshBasicMaterial({ color: below ? 0xdd0000 : 0x00aa00, depthTest: false });
  for (const [i, j] of cellsToMark) {
    const s = new THREE.Mesh(dotGeo, dm);
    s.position.set(minX + 20 * i + 10, below ? botY + 1 : topY - 7, minZ + 20 * j + 10);
    s.renderOrder = 10;
    root.add(s);
  }

  scene.add(new THREE.HemisphereLight(0xffffff, 0x666677, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.6);
  dl.position.set(below ? -60 : 60, below ? -150 : 150, 100);
  scene.add(dl);
  const dl2 = new THREE.DirectionalLight(0xffffff, 0.6);
  dl2.position.set(-80, 40, -60);
  scene.add(dl2);
  return scene;
}

function makeCamera(p: Part, info: MeshInfo, below: boolean): THREE.OrthographicCamera {
  // bounds in three.js coordinates (x, -y, -z)
  const mn = info.bounds.min, mx = info.bounds.max;
  const lo = new THREE.Vector3(mn[0], -mx[1], -mx[2]);
  const hi = new THREE.Vector3(mx[0], -mn[1], -mn[2]);
  const centre = lo.clone().add(hi).multiplyScalar(0.5);
  const radius = lo.distanceTo(hi) / 2 + 6;
  const dir = below ? new THREE.Vector3(0.55, -1.0, 0.75) : new THREE.Vector3(0.8, 0.75, 1.0);
  dir.normalize();
  const cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 1, radius * 10);
  cam.position.copy(centre).addScaledVector(dir, radius * 4);
  cam.up.set(0, 1, 0);
  cam.lookAt(centre);
  return cam;
}

main().catch((e) => {
  document.body.insertAdjacentHTML("beforeend", `<pre style="color:red">${String(e?.stack ?? e)}</pre>`);
  (window as any).__error = String(e);
});
