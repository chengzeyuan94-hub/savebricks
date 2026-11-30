// Model review renders: each fixed model in its designer colours with black edge lines, from the
// front-left (3/4, above) and the back-right (3/4, above), on white, labelled with name + pieces.
// URL params: ?ids=a,b,c&cols=2&size=360&title=...   (served from the repo root by shoot-model-review.ts)
import * as THREE from "three";
import { ldrawTransform } from "../core/geometry";
import type { Model, PartDef, ColourDef } from "../core/types";

interface MeshInfo { file: string; tris: number; edges: number; fixed: { colour: number; start: number; count: number }[] }

const q = new URLSearchParams(location.search);
const ids = (q.get("ids") ?? "").split(",").filter(Boolean);
const cols = Number(q.get("cols") ?? 2);
const size = Number(q.get("size") ?? 360);

const geoCache = new Map<string, { tri: THREE.BufferGeometry; edge: THREE.BufferGeometry; info: MeshInfo }>();

async function main() {
  const parts: PartDef[] = (await (await fetch("/catalog/parts.json")).json()).parts;
  const colours: ColourDef[] = (await (await fetch("/catalog/colours.json")).json()).colours;
  const index: Record<string, MeshInfo> = (await (await fetch("/web/public/meshes/index.json")).json()).parts;
  const partMap = new Map(parts.map((p) => [p.id, p]));
  const colourMap = new Map(colours.map((c) => [c.code, c]));
  document.getElementById("title")!.textContent = q.get("title") ?? `模型审查（${ids.length} 个）`;
  document.documentElement.style.setProperty("--cols", String(cols));

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size);
  renderer.setClearColor(0xffffff, 1);
  const grid = document.getElementById("grid")!;

  for (const id of ids) {
    const model: Model = await (await fetch(`/models/fixed/${id}.json?t=${Date.now()}`)).json();
    const pieces = model.steps.flat();
    const root = new THREE.Group();
    root.rotation.x = Math.PI; // LDraw (-Y up) -> three.js (+Y up)
    for (const pl of pieces) {
      const pd = partMap.get(pl.part)!;
      const g = await geometry(pl.part, index);
      const code = pl.colour === "any" ? 71 : pl.colour;
      const col = colourMap.get(code)!;
      const { pos, matrix: m } = ldrawTransform(pd, pl);
      const mat4 = new THREE.Matrix4().set(m[0], m[1], m[2], pos[0], m[3], m[4], m[5], pos[1], m[6], m[7], m[8], pos[2], 0, 0, 0, 1);
      const grp = new THREE.Group();
      grp.matrixAutoUpdate = false;
      grp.matrix.copy(mat4);
      const matFor = (c: number) => {
        const mc = colourMap.get(c) ?? col;
        return new THREE.MeshStandardMaterial({
          color: new THREE.Color(mc.rgb), roughness: 0.6, metalness: 0, side: THREE.DoubleSide,
          polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
        });
      };
      const mats: THREE.Material | THREE.Material[] = g.info.fixed.length
        ? [matFor(code), ...g.info.fixed.map(f => matFor(f.colour))]
        : matFor(code);
      const mesh = new THREE.Mesh(g.tri, mats);
      grp.add(mesh);
      const edgeColour = code === 0 || code === 70 ? 0x9a9a9a : 0x000000;
      grp.add(new THREE.LineSegments(g.edge, new THREE.LineBasicMaterial({ color: edgeColour })));
      root.add(grp);
    }
    const scene = new THREE.Scene();
    scene.add(root);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a96, 1.9));
    const dl = new THREE.DirectionalLight(0xffffff, 1.3);
    scene.add(dl);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const centre = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2 + 4;

    const card = document.createElement("div");
    card.className = "card";
    card.id = `card-${id}`;
    card.innerHTML = `<div class="label">${model.name} · ${pieces.length} 块<small>${model.id} · ${model.theme} · ${model.steps.length} 步</small></div>`;
    const views = document.createElement("div");
    views.className = "views";
    card.appendChild(views);
    grid.appendChild(card);
    for (const [label, dir] of [["前左方", new THREE.Vector3(-1, 0.9, 1)], ["后右方", new THREE.Vector3(1, 0.9, -1)]] as const) {
      const d = dir.clone().normalize();
      const cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 1, radius * 20);
      cam.position.copy(centre).addScaledVector(d, radius * 6);
      cam.up.set(0, 1, 0);
      cam.lookAt(centre);
      dl.position.copy(centre).add(new THREE.Vector3(d.x * 0.6 + 0.3, 1.5, d.z * 0.6 + 0.2).multiplyScalar(radius * 4));
      dl.target.position.copy(centre);
      dl.target.updateMatrixWorld();
      renderer.render(scene, cam);
      const c = document.createElement("canvas");
      c.width = size; c.height = size;
      c.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
      const wrap = document.createElement("div");
      wrap.appendChild(c);
      const cap = document.createElement("div");
      cap.className = "cap";
      cap.textContent = label;
      wrap.appendChild(cap);
      views.appendChild(wrap);
    }
  }
  (window as any).__done = true;
}

async function geometry(id: string, index: Record<string, MeshInfo>) {
  const hit = geoCache.get(id);
  if (hit) return hit;
  const info = index[id];
  const f = new Float32Array(await (await fetch(`/web/public/meshes/${info.file}`)).arrayBuffer());
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.BufferAttribute(f.slice(0, info.tris * 9), 3));
  tri.computeVertexNormals();
  if (info.fixed.length) {
    const main = info.fixed[0].start;
    tri.addGroup(0, main * 3, 0);
    info.fixed.forEach((fx, i) => tri.addGroup(fx.start * 3, fx.count * 3, i + 1));
  }
  const edge = new THREE.BufferGeometry();
  edge.setAttribute("position", new THREE.BufferAttribute(f.slice(info.tris * 9, info.tris * 9 + info.edges * 6), 3));
  const g = { tri, edge, info };
  geoCache.set(id, g);
  return g;
}

main().catch((e) => {
  document.body.insertAdjacentHTML("beforeend", `<pre style="color:red">${String(e?.stack ?? e)}</pre>`);
  (window as any).__error = String(e);
});
