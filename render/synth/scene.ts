// Synthetic photo renderer for the brick recogniser (headless Chrome, driven by generate.ts).
// window.synth.photo(opts)  -> one photo (JPEG) + exact instance-id map + metadata
// window.synth.refs(opts)   -> a grid of single-part reference crops (raw RGBA, alpha = mask)
// window.synth.sheet(opts)  -> contact sheet / instance-map visualisation (JPEG)
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { loadAssets, type Assets, type PartAsset } from "./assets";
import { layoutCrowded, layoutSpread, poseQuat, rotatedBox, shrinkPoly, type Placed, type PoseName } from "./layout";
import { Rng } from "./rng";
import { SPLITS, type Split } from "./split";
import { makeGround, type Ground } from "./textures";

let A: Assets;
let renderer: THREE.WebGLRenderer;
let envTex: THREE.Texture;
const TYRES = new Set(["3641", "6015", "56891"]);
// extra (non-catalogue) colours used for distractors with colour hint "any"
const EXTRA = [47, 47, 43, 36, 46, 34, 33, 28, 378, 272, 484, 26, 330, 308, 84, 191, 226, 321, 379, 30, 80, 135, 297, 10, 85, 3, 68, 13];

// ------------------------------------------------------------------ helpers
/** Colour temperature (K) -> linear-ish RGB multiplier (Tanner Helland approximation), normalised. */
function kelvin(k: number): THREE.Color {
  const t = k / 100;
  let r: number, g: number, b: number;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); }
  if (t >= 66) b = 255; else if (t <= 19) b = 0; else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (x: number) => Math.max(0, Math.min(255, x)) / 255;
  return new THREE.Color().setRGB(c(r), c(g), c(b), THREE.SRGBColorSpace);
}

function band(rng: Rng, bands: [number, number][]): number {
  const widths = bands.map(([a, b]) => b - a);
  const b = rng.weighted(bands, widths);
  return rng.range(b[0], b[1]);
}

function partColour(rng: Rng, part: PartAsset): number {
  if (!part.distractor) {
    const w = A.catColours.map((c) => ([0, 15, 71, 72].includes(c) ? 1.6 : 1));
    return rng.weighted(A.catColours, w);
  }
  if (part.colours !== "any") return rng.pick(part.colours);
  if (rng.chance(0.65)) return rng.pick(A.catColours);
  const extra = EXTRA.filter((c) => A.colours.has(c));
  return rng.pick(extra);
}

function makeMaterial(rng: Rng, code: number, part: PartAsset | null): THREE.MeshPhysicalMaterial {
  const lc = A.colours.get(code);
  const col = new THREE.Color(lc ? lc.rgb : "#888888");
  col.offsetHSL(0, rng.range(-0.02, 0.02), rng.range(-0.02, 0.02));
  const m = new THREE.MeshPhysicalMaterial({
    color: col, roughness: rng.range(0.25, 0.5), metalness: 0, clearcoat: rng.range(0.05, 0.35),
    clearcoatRoughness: rng.range(0.2, 0.5), side: THREE.DoubleSide, envMapIntensity: 1,
  });
  if (lc?.trans) {
    m.transparent = true;
    m.opacity = Math.min(0.75, lc.alpha * rng.range(0.55, 0.9));
    m.roughness = rng.range(0.05, 0.15);
    m.depthWrite = false;
  } else if (lc?.metal) {
    m.metalness = rng.range(0.7, 0.95);
    m.roughness = rng.range(0.25, 0.45);
  }
  if (part && TYRES.has(part.id)) { m.roughness = rng.range(0.65, 0.85); m.clearcoat = 0; }
  return m;
}

const idVert = `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const idFrag = `uniform vec3 idc; void main() { gl_FragColor = vec4(idc, 1.0); }`;
function idMaterial(id: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: idVert, fragmentShader: idFrag, side: THREE.DoubleSide,
    uniforms: { idc: { value: new THREE.Vector3((id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255) } },
  });
}

function groundMesh(g: Ground, rng: Rng, size: number): THREE.Mesh {
  const tex = new THREE.CanvasTexture(g.color);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const rep = size / g.tileLDU;
  tex.repeat.set(rep, rep);
  tex.offset.set(rng.next(), rng.next());
  tex.rotation = rng.range(0, Math.PI * 2);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: g.roughness, metalness: 0 });
  if (g.bump) {
    const bt = new THREE.CanvasTexture(g.bump);
    bt.wrapS = bt.wrapT = THREE.RepeatWrapping;
    bt.repeat.copy(tex.repeat); bt.offset.copy(tex.offset); bt.rotation = tex.rotation;
    mat.bumpMap = bt;
    mat.bumpScale = g.bumpScale;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  mesh.userData.ownGeo = true;
  return mesh;
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.userData.ownGeo) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mt of mats) {
      const sm = mt as THREE.MeshStandardMaterial;
      sm.map?.dispose(); sm.bumpMap?.dispose();
      mt.dispose();
    }
  });
}

function disposeLights(scene: THREE.Scene) {
  const dl = scene.userData.key as THREE.DirectionalLight | undefined;
  dl?.shadow.map?.dispose();
  dl?.dispose();
}

interface LightSpec { cct: number; key: number; elev: number; azim: number; env: number; envRot: number; shadowRadius: number; exposure: number; fill: number }

function sampleLight(rng: Rng, split: Split): LightSpec {
  const sd = SPLITS[split];
  return {
    cct: Math.round(band(rng, sd.cctK)), key: band(rng, sd.keyIntensity), elev: rng.range(35, 85), azim: rng.range(0, 360),
    env: rng.range(sd.envIntensity[0], sd.envIntensity[1]), envRot: rng.range(0, 360), shadowRadius: rng.range(2, 9),
    exposure: rng.range(sd.exposure[0], sd.exposure[1]), fill: rng.range(0, 0.35),
  };
}

function addLights(scene: THREE.Scene, L: LightSpec, centre: THREE.Vector3, extent: number, mapSize: number) {
  // light objects are created once per scene and updated on later calls (refs re-light every tile)
  scene.environment = envTex;
  scene.environmentIntensity = L.env;
  scene.environmentRotation.set(0, (L.envRot * Math.PI) / 180, 0);
  let dl = scene.userData.key as THREE.DirectionalLight | undefined;
  let hemi = scene.userData.fill as THREE.HemisphereLight | undefined;
  if (!dl) {
    dl = new THREE.DirectionalLight(0xffffff, 1);
    dl.castShadow = true;
    dl.shadow.mapSize.set(mapSize, mapSize);
    hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 0);
    scene.add(dl, dl.target, hemi);
    scene.userData.key = dl;
    scene.userData.fill = hemi;
  }
  dl.color.copy(kelvin(L.cct));
  dl.intensity = L.key;
  const e = (L.elev * Math.PI) / 180, a = (L.azim * Math.PI) / 180;
  const dir = new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
  dl.position.copy(centre).addScaledVector(dir, extent * 3);
  dl.target.position.copy(centre);
  dl.target.updateMatrixWorld();
  const sc = dl.shadow.camera as THREE.OrthographicCamera;
  sc.left = -extent; sc.right = extent; sc.top = extent; sc.bottom = -extent;
  sc.near = extent * 0.5; sc.far = extent * 6;
  sc.updateProjectionMatrix();
  dl.shadow.radius = L.shadowRadius;
  dl.shadow.bias = -0.0004;
  dl.shadow.normalBias = 0.6;
  hemi!.intensity = L.fill;
  renderer.toneMappingExposure = L.exposure;
}

function partMesh(p: Placed, mat: THREE.Material, id: number): THREE.Mesh {
  const mats: THREE.Material[] = [mat];
  for (const fc of p.part.fixed) mats.push(makeMaterial(new Rng(fc + id), fc, null));
  const m = new THREE.Mesh(p.part.geo, mats);
  m.quaternion.copy(p.quat);
  m.position.copy(p.pos);
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.id = id;
  return m;
}

/** Ground polygon seen by the camera (frustum corner rays intersected with y = 0). */
function groundPoly(cam: THREE.PerspectiveCamera): [number, number][] {
  const out: [number, number][] = [];
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = new THREE.Vector3(x, y, 0.5).unproject(cam);
    const d = p.sub(cam.position).normalize();
    const t = -cam.position.y / d.y;
    out.push([cam.position.x + d.x * t, cam.position.z + d.z * t]);
  }
  return out;
}
function polyArea(p: [number, number][]): number {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return Math.abs(s) / 2;
}

function b64(u8: Uint8Array | Uint8ClampedArray): string {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, Array.from(u8.subarray(i, i + CH)));
  return btoa(s);
}

/** Screen-space bbox (pixels, y down) of the 8 corners of a placed part's box. */
function screenBox(p: Placed, cam: THREE.PerspectiveCamera, W: number, H: number): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    const b = p.part.box;
    v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyQuaternion(p.quat).add(p.pos).project(cam);
    const px = ((v.x + 1) / 2) * W, py = ((1 - v.y) / 2) * H;
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  return [x0, y0, x1, y1];
}
/** Exact projected bbox of all vertices (for the mask alignment check). */
function vertexBox(p: Placed, cam: THREE.PerspectiveCamera, W: number, H: number): number[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const v = new THREE.Vector3(), a = p.part.positions;
  for (let i = 0; i < a.length; i += 3) {
    v.set(a[i], a[i + 1], a[i + 2]).applyQuaternion(p.quat).add(p.pos).project(cam);
    const px = ((v.x + 1) / 2) * W, py = ((1 - v.y) / 2) * H;
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  return [x0, y0, x1 - x0, y1 - y0];
}

// ------------------------------------------------------------------ photo
/** Beauty render to the canvas: scene pass (4x MSAA) + ground-truth ambient occlusion (GTAO,
 * contact darkening between touching parts) + tone mapping / sRGB output. */
const composers = new Map<string, { c: EffectComposer; rp: RenderPass; ao: GTAOPass }>();
function renderBeauty(scene: THREE.Scene, cam: THREE.PerspectiveCamera, W: number, H: number, ao: { radius: number; intensity: number } | null) {
  if (!ao) { renderer.setRenderTarget(null); renderer.render(scene, cam); return; }
  const key = `${W}x${H}`;
  let e = composers.get(key);
  if (!e) {
    const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
    const c = new EffectComposer(renderer, rt);
    c.setPixelRatio(1);
    c.setSize(W, H);
    const rp = new RenderPass(scene, cam);
    const aoPass = new GTAOPass(scene, cam, W, H);
    c.addPass(rp); c.addPass(aoPass); c.addPass(new OutputPass());
    e = { c, rp, ao: aoPass };
    composers.set(key, e);
  }
  e.rp.scene = scene; e.rp.camera = cam;
  e.ao.scene = scene; e.ao.camera = cam;
  e.ao.updateGtaoMaterial({ radius: ao.radius, distanceExponent: 1, thickness: ao.radius * 0.4, scale: 1, samples: 16 });
  e.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  e.ao.blendIntensity = ao.intensity;
  e.c.render();
}

export interface PhotoOpts { seed: number; subset: "spread" | "crowded"; split: Split; verify?: number; noAO?: boolean }

function pickParts(rng: Rng, n: number, distractorShare: number): PartAsset[] {
  const out: PartAsset[] = [];
  for (let i = 0; i < n; i++) {
    if (rng.chance(distractorShare)) {
      const d = A.distractors;
      out.push(rng.weighted(d, d.map((p) => (p.group === "plate" ? 0.2 : 1))));
    } else out.push(rng.pick(A.parts));
  }
  return out;
}

async function photo(o: PhotoOpts) {
  const t0 = performance.now();
  const rng = new Rng(o.seed);
  const sd = SPLITS[o.split];
  const aspect = rng.pick(["4:3", "3:4", "1:1"]);
  const [W, H] = aspect === "4:3" ? [1024, 768] : aspect === "3:4" ? [768, 1024] : [1024, 1024];
  const fov = rng.range(40, 70), tilt = rng.range(0, 25), yaw = rng.range(0, 360);
  const tr = (tilt * Math.PI) / 180, yr = (yaw * Math.PI) / 180;
  const makeCam = (s12: number) => {
    const D = (40 * H) / (2 * s12 * Math.tan((fov * Math.PI) / 360));
    const cam = new THREE.PerspectiveCamera(fov, W / H, D * 0.2, D * 4);
    cam.position.set(D * Math.sin(tr) * Math.sin(yr), D * Math.cos(tr), D * Math.sin(tr) * Math.cos(yr));
    cam.up.set(-Math.sin(yr), 0, -Math.cos(yr));
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    return { cam, D };
  };
  // 1) parts, 2) how much ground they should cover, 3) camera scale (a 1x2 brick spans 15-70 px)
  // chosen so that the layout fills the intended share of the frame, 4) layout.
  const crowded = o.subset === "crowded";
  const n = crowded ? Math.round(rng.logRange(80, 400)) : Math.round(rng.logRange(15, 150));
  const picks = pickParts(rng, n, crowded ? rng.range(0.15, 0.35) : rng.range(0.05, 0.2));
  const foot = picks.reduce((s, p) => { const z = p.box.getSize(new THREE.Vector3()); return s + z.x * z.z; }, 0);
  const density = crowded ? rng.range(0.9, 2.0) : rng.range(0.1, 0.35);   // part footprint / region area
  const fill = crowded ? rng.range(0.55, 1.2) : rng.range(0.65, 0.94);     // region size / frame size (linear)
  const s0 = 40;
  const v0 = polyArea(groundPoly(makeCam(s0).cam));
  const wantView = foot / density / (fill * fill);
  // crowded: half of the images are wide shots at an independent scale (the heap then covers only
  // part of the frame), otherwise nearly every crowded image would be a 70 px close-up
  const wide = crowded && rng.chance(0.5);
  const s12 = wide ? rng.logRange(18, 50) : Math.max(15, Math.min(70, rng.range(0.9, 1.1) * s0 * Math.sqrt(v0 / wantView)));
  const { cam, D } = makeCam(s12);
  const view = groundPoly(cam);
  const viewArea = polyArea(view);
  const f = Math.max(0.3, Math.min(1.25, Math.sqrt(foot / density / viewArea)));
  const region = shrinkPoly(view, f);
  let placed: Placed[];
  let layoutInfo: Record<string, number | string> = { requested: n, density: +density.toFixed(3), region_scale: +f.toFixed(3) };
  if (crowded) layoutInfo.shot = wide ? "wide" : "fill";
  if (!crowded) {
    picks.sort((a, b) => { const sa = a.box.getSize(new THREE.Vector3()), sb = b.box.getSize(new THREE.Vector3()); return sb.x * sb.z - sa.x * sa.z; });
    placed = layoutSpread(rng, picks.map((part) => ({ part })), region);
  } else {
    const ext = Math.sqrt(polyArea(region));
    const clusters = rng.int(0, 5);
    const maxHeight = rng.range(40, 100);
    placed = layoutCrowded(rng, picks.map((part) => ({ part })), region, {
      clusters, clusterSigma: ext * rng.range(0.08, 0.2), clusterShare: rng.range(0.2, 0.6), maxTiltDeg: 20, maxHeight, tries: 4,
    });
    layoutInfo = { ...layoutInfo, clusters, max_height_ldu: Math.round(maxHeight) };
  }
  layoutInfo.placed = placed.length;

  // ---- scene
  const scene = new THREE.Scene();
  const family = rng.weighted(sd.backgrounds, sd.backgroundWeights);
  const g = makeGround(rng, family, sd.plainColours);
  const ext = Math.sqrt(viewArea);
  scene.add(groundMesh(g, rng, ext * 4));
  const L = sampleLight(rng, o.split);
  addLights(scene, L, new THREE.Vector3(0, 0, 0), ext * Math.max(0.85, f * 0.8), 4096);
  const meshes: THREE.Mesh[] = [];
  const colours: number[] = [];
  placed.forEach((p, i) => {
    const code = partColour(rng, p.part);
    colours.push(code);
    const m = partMesh(p, makeMaterial(rng, code, p.part), i + 1);
    meshes.push(m);
    scene.add(m);
  });
  renderer.setSize(W, H, false);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, W, H);
  const aoSpec = o.noAO ? null : { radius: rng.range(10, 22), intensity: rng.range(0.7, 1.0) };
  renderBeauty(scene, cam, W, H, aoSpec);
  const tRender = performance.now();

  // ---- post-process: blur, white balance, vignette, sensor noise, JPEG
  const blur = rng.chance(0.25) ? 0 : rng.range(0, 1.5);
  const noise = rng.range(1, 6), chroma = rng.range(0, 2.5), vign = rng.range(0.05, 0.3);
  const wb = [rng.range(0.96, 1.04), 1, rng.range(0.96, 1.04)];
  const jpegQ = rng.int(55, 95);
  const pc = document.createElement("canvas");
  pc.width = W; pc.height = H;
  const ctx = pc.getContext("2d", { willReadFrequently: true })!;
  if (blur > 0.15) ctx.filter = `blur(${blur.toFixed(2)}px)`;
  ctx.drawImage(renderer.domElement, 0, 0);
  ctx.filter = "none";
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const nr = new Rng(o.seed ^ 0x5bd1e995);
  const cx = W / 2, cy = H / 2, r2 = cx * cx + cy * cy;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const v = 1 - vign * (((x - cx) ** 2 + (y - cy) ** 2) / r2);
    const n0 = nr.normal() * noise;
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * wb[c] * v + n0 + (chroma > 0 ? (nr.next() - 0.5) * chroma * 2 : 0);
  }
  ctx.putImageData(img, 0, 0);
  const jpg = pc.toDataURL("image/jpeg", jpegQ / 100).split(",")[1];

  // ---- instance id pass (no AA) + per-instance full (unoccluded) pixel counts
  const ground = scene.children[0];
  ground.visible = false;
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 0, depthBuffer: true });
  const idMats = meshes.map((m) => idMaterial(m.userData.id));
  const photoMats = meshes.map((m) => m.material);
  meshes.forEach((m, i) => { m.material = idMats[i]; m.castShadow = false; });
  const savedEnv = scene.environment;
  scene.environment = null;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(scene, cam);
  const buf = new Uint8Array(W * H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
  const N = meshes.length + 1;
  const vis = new Int32Array(N), full = new Int32Array(N);
  const bb = new Float64Array(N * 4).fill(NaN);
  const inst = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    const row = (H - 1 - y) * W;     // GL rows are bottom-up
    for (let x = 0; x < W; x++) {
      const k = (row + x) * 4;
      const id = buf[k] + 256 * buf[k + 1] + 65536 * buf[k + 2];
      const o3 = (y * W + x) * 3;
      inst[o3] = buf[k]; inst[o3 + 1] = buf[k + 1]; inst[o3 + 2] = buf[k + 2];
      if (!id || id >= N) continue;
      vis[id]++;
      const b = id * 4;
      if (isNaN(bb[b])) { bb[b] = x; bb[b + 1] = y; bb[b + 2] = x; bb[b + 3] = y; }
      else { if (x < bb[b]) bb[b] = x; if (x > bb[b + 2]) bb[b + 2] = x; if (y < bb[b + 1]) bb[b + 1] = y; if (y > bb[b + 3]) bb[b + 3] = y; }
    }
  }
  // batches of instances whose screen boxes do not overlap: each batch rendered alone gives exact
  // unoccluded masks for all its members at once.
  const sbox = placed.map((p) => screenBox(p, cam, W, H));
  const batches: number[][] = [];
  const order = placed.map((_, i) => i).filter((i) => sbox[i][2] >= 0 && sbox[i][0] < W && sbox[i][3] >= 0 && sbox[i][1] < H);
  const ov = (a: number[], b: number[]) => a[0] - 2 < b[2] && b[0] - 2 < a[2] && a[1] - 2 < b[3] && b[1] - 2 < a[3];
  for (const i of order) {
    let put = false;
    for (const bt of batches) if (!bt.some((j) => ov(sbox[i], sbox[j]))) { bt.push(i); put = true; break; }
    if (!put) batches.push([i]);
  }
  const fullBox = new Float64Array(N * 4).fill(NaN);
  const wantVerify = o.verify ?? 0;
  for (const bt of batches) {
    const inB = new Set(bt);
    meshes.forEach((m, i) => { m.visible = inB.has(i); });
    renderer.clear();
    renderer.render(scene, cam);
    // read only the union of the batch boxes
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const i of bt) { x0 = Math.min(x0, sbox[i][0]); y0 = Math.min(y0, sbox[i][1]); x1 = Math.max(x1, sbox[i][2]); y1 = Math.max(y1, sbox[i][3]); }
    x0 = Math.max(0, Math.floor(x0) - 2); y0 = Math.max(0, Math.floor(y0) - 2); x1 = Math.min(W - 1, Math.ceil(x1) + 2); y1 = Math.min(H - 1, Math.ceil(y1) + 2);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const sub = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, x0, H - 1 - y1, w, h, sub);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const k = (yy * w + xx) * 4;
      const id = sub[k] + 256 * sub[k + 1] + 65536 * sub[k + 2];
      if (!id || id >= N) continue;
      full[id]++;
      if (wantVerify) {
        const X = x0 + xx, Y = y1 - yy, b = id * 4;
        if (isNaN(fullBox[b])) { fullBox[b] = X; fullBox[b + 1] = Y; fullBox[b + 2] = X; fullBox[b + 3] = Y; }
        else { fullBox[b] = Math.min(fullBox[b], X); fullBox[b + 1] = Math.min(fullBox[b + 1], Y); fullBox[b + 2] = Math.max(fullBox[b + 2], X); fullBox[b + 3] = Math.max(fullBox[b + 3], Y); }
      }
    }
  }
  renderer.setRenderTarget(null);
  rt.dispose();
  scene.environment = savedEnv;
  meshes.forEach((m, i) => { m.material = photoMats[i]; m.visible = true; });
  idMats.forEach((m) => m.dispose());

  const instances = [];
  const verify: any[] = [];
  for (let i = 0; i < placed.length; i++) {
    const id = i + 1;
    if (full[id] === 0 && vis[id] === 0) continue;
    const p = placed[i];
    const b = id * 4;
    const bbox = vis[id] ? [bb[b], bb[b + 1], bb[b + 2] - bb[b] + 1, bb[b + 3] - bb[b + 1] + 1] : [0, 0, 0, 0];
    instances.push({
      id, part: p.part.distractor ? p.part.key : p.part.id, colour: colours[i], pose: p.pose as PoseName,
      visible_px: vis[id], full_px: Math.max(full[id], vis[id]),
      visible_frac: +(vis[id] / Math.max(full[id], vis[id], 1)).toFixed(4), bbox,
    });
    if (verify.length < wantVerify && full[id] > 200) {
      const vb = vertexBox(p, cam, W, H);
      const insideFrame = vb[0] >= 0 && vb[1] >= 0 && vb[0] + vb[2] <= W && vb[1] + vb[3] <= H;
      if (insideFrame) verify.push({ id, part: p.part.key, projected_bbox: vb.map((x) => +x.toFixed(2)), mask_bbox_full: [fullBox[b], fullBox[b + 1], fullBox[b + 2] - fullBox[b] + 1, fullBox[b + 3] - fullBox[b + 1] + 1] });
    }
  }
  disposeLights(scene);
  disposeScene(scene);
  const meta = {
    width: W, height: H, seed: o.seed, subset: o.subset,
    background: { family: g.family, params: { ...g.params, tile_ldu: Math.round(g.tileLDU), roughness: +g.roughness.toFixed(3) } },
    light: {
      cct_k: L.cct, key_intensity: +L.key.toFixed(3), key_elevation_deg: +L.elev.toFixed(1), key_azimuth_deg: +L.azim.toFixed(1),
      env_intensity: +L.env.toFixed(3), env_rotation_deg: +L.envRot.toFixed(1), shadow_radius: +L.shadowRadius.toFixed(2),
      fill_intensity: +L.fill.toFixed(3), exposure: +L.exposure.toFixed(3),
      ao_radius_ldu: aoSpec ? +aoSpec.radius.toFixed(1) : 0, ao_intensity: aoSpec ? +aoSpec.intensity.toFixed(2) : 0,
    },
    camera: {
      tilt_deg: +tilt.toFixed(2), fov: +fov.toFixed(2), yaw: +yaw.toFixed(2), aspect, px_per_1x2: +s12.toFixed(1), distance_ldu: Math.round(D),
      sensor_noise: +noise.toFixed(2), chroma_noise: +chroma.toFixed(2), vignette: +vign.toFixed(3), white_balance: wb.map((x) => +x.toFixed(3)),
      layout: layoutInfo,
    },
    jpeg_q: jpegQ, blur: +blur.toFixed(2), instances,
  };
  return { jpg, inst: b64(inst), meta, verify, timing: { render_ms: tRender - t0, total_ms: performance.now() - t0, batches: batches.length } };
}

// ------------------------------------------------------------------ refs
export interface RefItem { part: string; colour: number; pose: PoseName; yaw: number; tilt: number }
export interface RefOpts { seed: number; items: RefItem[]; cols: number; tile: number; degrade: number }

const LIGHT_PRESETS = [
  // all inside the train ranges of split.ts
  (r: Rng): LightSpec => ({ cct: Math.round(r.range(4800, 5800)), key: r.range(1.6, 2.4), elev: r.range(70, 85), azim: r.range(0, 360), env: r.range(0.6, 0.9), envRot: r.range(0, 360), shadowRadius: 7, exposure: r.range(0.9, 1.1), fill: 0 }),
  (r: Rng): LightSpec => ({ cct: Math.round(r.range(3600, 4300)), key: r.range(2.4, 3.3), elev: r.range(35, 50), azim: r.range(0, 360), env: r.range(0.35, 0.5), envRot: r.range(0, 360), shadowRadius: 3, exposure: r.range(0.9, 1.1), fill: 0.1 }),
  (r: Rng): LightSpec => ({ cct: Math.round(r.range(5800, 6800)), key: r.range(2.0, 3.0), elev: r.range(50, 65), azim: r.range(0, 360), env: r.range(0.5, 0.8), envRot: r.range(0, 360), shadowRadius: 4, exposure: r.range(0.9, 1.1), fill: 0 }),
  (r: Rng): LightSpec => ({ cct: Math.round(r.range(4300, 5500)), key: r.range(1.6, 1.9), elev: r.range(60, 85), azim: r.range(0, 360), env: r.range(0.8, 0.9), envRot: r.range(0, 360), shadowRadius: 9, exposure: r.range(0.95, 1.15), fill: 0.3 }),
];

async function refs(o: RefOpts) {
  const rng = new Rng(o.seed);
  const T = o.tile, cols = o.cols, rows = Math.ceil(o.items.length / cols);
  const CW = cols * T, CH = rows * T;
  renderer.setSize(CW, CH, false);
  const sd = SPLITS.train;
  const g = makeGround(rng, rng.weighted(sd.backgrounds, sd.backgroundWeights), sd.plainColours);
  const scene = new THREE.Scene();
  const ground = groundMesh(g, rng, 3000);
  scene.add(ground);
  const gm = ground.material as THREE.MeshStandardMaterial;
  const cam = new THREE.PerspectiveCamera(45, 1, 1, 5000);
  const rt = new THREE.WebGLRenderTarget(CW, CH, { samples: 0 });
  const setups: { mesh: THREE.Mesh; L: LightSpec; fov: number; pos: THREE.Vector3; look: THREE.Vector3; off: number[]; texOff: number[]; texRot: number; preset: number; deg: number }[] = [];
  const v = new THREE.Vector3();
  for (const it of o.items) {
    const part = A.byKey.get(it.part)!;
    const { q: qp } = poseQuat(it.pose, rng);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (it.yaw * Math.PI) / 180).multiply(qp);
    const bx = rotatedBox(part, q);
    const pos = new THREE.Vector3(-(bx.min.x + bx.max.x) / 2, -bx.min.y, -(bx.min.z + bx.max.z) / 2);
    const mesh = partMesh({ part, pose: it.pose, quat: q, pos, yawDeg: it.yaw, tiltDeg: 0 }, makeMaterial(rng, it.colour, part), 1);
    const preset = rng.int(0, LIGHT_PRESETS.length - 1);
    const L = LIGHT_PRESETS[preset](rng);
    const fov = rng.range(35, 60);
    const size = bx.getSize(new THREE.Vector3());
    const rad = size.length() / 2;
    const look = new THREE.Vector3(0, size.y / 2, 0);
    const tr = (it.tilt * Math.PI) / 180;
    const dist = (rad / Math.sin((fov * Math.PI) / 360)) * 2.2;
    const cpos = new THREE.Vector3(0, Math.cos(tr) * dist, Math.sin(tr) * dist).add(look);
    // exact crop: project vertices with the provisional camera, then a square view offset around them
    cam.fov = fov; cam.aspect = 1; cam.near = dist * 0.1; cam.far = dist * 4; cam.clearViewOffset();
    cam.position.copy(cpos); cam.up.set(0, 0, -1); cam.lookAt(look); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const S = 1024, a = part.positions;
    for (let i = 0; i < a.length; i += 3) {
      v.set(a[i], a[i + 1], a[i + 2]).applyQuaternion(q).add(pos).project(cam);
      const px = ((v.x + 1) / 2) * S, py = ((1 - v.y) / 2) * S;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    const side = Math.max(x1 - x0, y1 - y0) * rng.range(1.12, 1.35);
    const cxp = (x0 + x1) / 2 + rng.range(-0.04, 0.04) * side, cyp = (y0 + y1) / 2 + rng.range(-0.04, 0.04) * side;
    setups.push({ mesh, L, fov, pos: cpos, look, off: [S, S, cxp - side / 2, cyp - side / 2, side, side], texOff: [rng.next(), rng.next()], texRot: rng.range(0, Math.PI * 2), preset, deg: rng.chance(o.degrade) ? rng.range(28, 110) : 0 });
  }
  const useCam = (s: (typeof setups)[number]) => {
    cam.fov = s.fov; cam.position.copy(s.pos); cam.up.set(0, 0, -1); cam.lookAt(s.look);
    const dist = s.pos.distanceTo(s.look);
    cam.near = dist * 0.1; cam.far = dist * 4;
    cam.setViewOffset(s.off[0], s.off[1], s.off[2], s.off[3], s.off[4], s.off[5]);
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  };
  renderer.setScissorTest(true);
  // colour pass
  renderer.setRenderTarget(null);
  setups.forEach((s, k) => {
    const c = k % cols, r = Math.floor(k / cols);
    const vy = CH - (r + 1) * T;
    renderer.setViewport(c * T, vy, T, T); renderer.setScissor(c * T, vy, T, T);
    addLights(scene, s.L, new THREE.Vector3(0, 0, 0), 200, 1024);
    gm.map!.offset.set(s.texOff[0], s.texOff[1]); gm.map!.rotation = s.texRot;
    if (gm.bumpMap) { gm.bumpMap.offset.copy(gm.map!.offset); gm.bumpMap.rotation = s.texRot; }
    scene.add(s.mesh);
    useCam(s);
    renderer.render(scene, cam);
    scene.remove(s.mesh);
  });
  const pc = document.createElement("canvas");
  pc.width = CW; pc.height = CH;
  const ctx = pc.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(renderer.domElement, 0, 0);
  // mask pass
  ground.visible = false;
  const env = scene.environment;
  scene.environment = null;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 1);
  const white = idMaterial(1);
  setups.forEach((s, k) => {
    const c = k % cols, r = Math.floor(k / cols);
    const vy = CH - (r + 1) * T;
    // render targets use their own viewport / scissor (renderer.setViewport only affects the canvas)
    rt.viewport.set(c * T, vy, T, T); rt.scissor.set(c * T, vy, T, T); rt.scissorTest = true;
    renderer.setRenderTarget(rt);
    renderer.clear();
    const mats = s.mesh.material;
    s.mesh.material = white;
    scene.add(s.mesh);
    useCam(s);
    renderer.render(scene, cam);
    scene.remove(s.mesh);
    s.mesh.material = mats;
  });
  const mask = new Uint8Array(CW * CH * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, CW, CH, mask);
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  scene.environment = env;
  rt.dispose();
  // crops
  const out: { rgba: string; preset: number; degrade: number }[] = [];
  const tc = document.createElement("canvas"); tc.width = tc.height = T;
  const tctx = tc.getContext("2d", { willReadFrequently: true })!;
  const sc = document.createElement("canvas");
  const sctx = sc.getContext("2d")!;
  setups.forEach((s, k) => {
    const c = k % cols, r = Math.floor(k / cols);
    tctx.clearRect(0, 0, T, T);
    if (s.deg > 0) {
      const n = Math.round(s.deg);
      sc.width = sc.height = n;
      sctx.imageSmoothingQuality = "high";
      sctx.drawImage(pc, c * T, r * T, T, T, 0, 0, n, n);
      tctx.imageSmoothingQuality = "high";
      tctx.drawImage(sc, 0, 0, n, n, 0, 0, T, T);
    } else tctx.drawImage(pc, c * T, r * T, T, T, 0, 0, T, T);
    const im = tctx.getImageData(0, 0, T, T).data;
    const rgba = new Uint8Array(T * T * 4);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = (y * T + x) * 4;
      const mk = ((CH - 1 - (r * T + y)) * CW + c * T + x) * 4;
      rgba[i] = im[i]; rgba[i + 1] = im[i + 1]; rgba[i + 2] = im[i + 2]; rgba[i + 3] = mask[mk] > 0 ? 255 : 0;
    }
    out.push({ rgba: b64(rgba), preset: s.preset, degrade: Math.round(s.deg) });
    const mats = Array.isArray(s.mesh.material) ? s.mesh.material : [s.mesh.material];
    mats.forEach((m) => m.dispose());
  });
  white.dispose();
  disposeLights(scene);
  disposeScene(scene);
  return { crops: out, background: { family: g.family, params: g.params } };
}

// ------------------------------------------------------------------ sheets
interface SheetOpts { images: string[]; cols: number; cell: number; labels?: string[]; overlay?: string[]; q?: number }
async function loadImg(url: string): Promise<HTMLImageElement> {
  const im = new Image();
  im.src = url;
  await im.decode();
  return im;
}
/** Contact sheet; with overlay[i] (instance png url) draws the coloured instance map over image i
 * and the bbox of every instance. */
async function sheet(o: SheetOpts) {
  const ims = await Promise.all(o.images.map(loadImg));
  const rows = Math.ceil(ims.length / o.cols);
  const c = document.createElement("canvas");
  c.width = o.cols * o.cell; c.height = rows * o.cell;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#222"; ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < ims.length; i++) {
    const im = ims[i];
    const s = Math.min(o.cell / im.width, o.cell / im.height) * 0.98;
    const w = im.width * s, h = im.height * s;
    const x = (i % o.cols) * o.cell + (o.cell - w) / 2, y = Math.floor(i / o.cols) * o.cell + (o.cell - h) / 2;
    if (o.overlay?.[i]) {
      const ov = await loadImg(o.overlay[i]);
      const tc = document.createElement("canvas"); tc.width = ov.width; tc.height = ov.height;
      const t = tc.getContext("2d", { willReadFrequently: true })!;
      t.drawImage(im, 0, 0);
      const base = t.getImageData(0, 0, ov.width, ov.height);
      t.drawImage(ov, 0, 0);
      const id = t.getImageData(0, 0, ov.width, ov.height);
      const boxes = new Map<number, number[]>();
      for (let p = 0; p < id.data.length; p += 4) {
        const k = id.data[p] + 256 * id.data[p + 1] + 65536 * id.data[p + 2];
        if (!k) continue;
        const hue = (k * 137.508) % 360;
        const col = new THREE.Color().setHSL(hue / 360, 0.9, 0.55);
        base.data[p] = base.data[p] * 0.35 + col.r * 255 * 0.65;
        base.data[p + 1] = base.data[p + 1] * 0.35 + col.g * 255 * 0.65;
        base.data[p + 2] = base.data[p + 2] * 0.35 + col.b * 255 * 0.65;
        const px = (p / 4) % ov.width, py = Math.floor(p / 4 / ov.width);
        const b = boxes.get(k);
        if (!b) boxes.set(k, [px, py, px, py]); else { b[0] = Math.min(b[0], px); b[1] = Math.min(b[1], py); b[2] = Math.max(b[2], px); b[3] = Math.max(b[3], py); }
      }
      t.putImageData(base, 0, 0);
      t.lineWidth = 1;
      for (const [k, b] of boxes) { t.strokeStyle = `hsl(${(k * 137.508) % 360},90%,70%)`; t.strokeRect(b[0] + 0.5, b[1] + 0.5, b[2] - b[0], b[3] - b[1]); }
      ctx.drawImage(tc, x, y, w, h);
    } else ctx.drawImage(im, x, y, w, h);
    if (o.labels?.[i]) {
      ctx.font = "14px sans-serif"; ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(x, y, ctx.measureText(o.labels[i]).width + 8, 18);
      ctx.fillStyle = "#fff"; ctx.fillText(o.labels[i], x + 4, y + 14);
    }
  }
  return c.toDataURL("image/jpeg", o.q ?? 0.88).split(",")[1];
}

async function init() {
  A = await loadAssets();
  const canvas = document.getElementById("c") as HTMLCanvasElement;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const pmrem = new THREE.PMREMGenerator(renderer);
  envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return { parts: A.parts.map((p) => p.key), distractors: A.distractors.map((p) => p.key), catColours: A.catColours };
}

(window as any).synth = { init, photo, refs, sheet };
(window as any).__ready = true;
