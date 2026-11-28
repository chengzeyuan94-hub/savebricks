// Mesh pack loader (docs/SPEC.md "Mesh pack") and part object factory.
import * as THREE from "three";
import { catalog, colourHex } from "../catalog";
import type { RenderPlacement } from "../types";

interface MeshEntry {
  file: string;
  tris: number;
  edges: number;
  fixed: { colour: number; start: number; count: number }[];
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

interface PartGeom {
  geometry: THREE.BufferGeometry; // groups: 0 = main colour, i>0 = fixed[i-1]
  edges: THREE.BufferGeometry;
  fixed: { colour: number; start: number; count: number }[];
  bounds: THREE.Box3;
}

const BASE = import.meta.env.BASE_URL;
let indexP: Promise<Record<string, MeshEntry>> | null = null;
const geomCache = new Map<string, Promise<PartGeom>>();

function meshIndex() {
  if (!indexP) {
    indexP = fetch(`${BASE}meshes/index.json`)
      .then((r) => (r.ok ? r.json() : { parts: {} }))
      .then((j) => (j.parts ?? {}) as Record<string, MeshEntry>)
      .catch(() => ({}));
  }
  return indexP;
}

export function loadPartGeom(id: string): Promise<PartGeom> {
  let p = geomCache.get(id);
  if (!p) {
    p = (async () => {
      const idx = await meshIndex();
      const e = idx[id];
      if (!e) return boxGeom(id);
      const buf = await fetch(`${BASE}meshes/${e.file}`).then((r) => {
        if (!r.ok) throw new Error(`mesh ${id}: HTTP ${r.status}`);
        return r.arrayBuffer();
      });
      const all = new Float32Array(buf);
      const triF = all.subarray(0, e.tris * 9);
      const edgeF = all.subarray(e.tris * 9, e.tris * 9 + e.edges * 6);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(triF), 3));
      g.computeVertexNormals();
      const fixed = [...e.fixed].sort((a, b) => a.start - b.start);
      const mainEnd = fixed.length ? fixed[0].start : e.tris;
      g.addGroup(0, mainEnd * 3, 0);
      fixed.forEach((f, i) => g.addGroup(f.start * 3, f.count * 3, i + 1));
      const eg = new THREE.BufferGeometry();
      eg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(edgeF), 3));
      const bounds = new THREE.Box3(new THREE.Vector3(...e.bounds.min), new THREE.Vector3(...e.bounds.max));
      return { geometry: g, edges: eg, fixed, bounds };
    })().catch(() => boxGeom(id));
    geomCache.set(id, p);
  }
  return p;
}

/** Fallback when a part has no mesh: its body box from parts.json. */
function boxGeom(id: string): PartGeom {
  const part = catalog().partById.get(id);
  const w = (part?.w ?? 1) * 20, d = (part?.d ?? 1) * 20, h = (part?.h ?? 3) * 8;
  const minX = part?.bbox.minX ?? -w / 2, minZ = part?.bbox.minZ ?? -d / 2, top = part?.bbox.topY ?? 0;
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(minX + w / 2, top + h / 2, minZ + d / 2);
  g.clearGroups();
  g.addGroup(0, g.getAttribute("position").count, 0);
  const eg = new THREE.EdgesGeometry(g);
  const bounds = new THREE.Box3(new THREE.Vector3(minX, top, minZ), new THREE.Vector3(minX + w, top + h, minZ + d));
  return { geometry: g, edges: eg, fixed: [], bounds };
}

const matCache = new Map<string, THREE.Material>();

export function surfaceMaterial(colour: number, highlight = false, ghost = false, bodyTop = 0): THREE.MeshStandardMaterial {
  const key = `s${colour}:${bodyTop}${ghost ? "g" : ""}${highlight ? "h" : ""}`;
  let m = matCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const hex = colourHex(colour);
    m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex).lerp(new THREE.Color("#fff5dd"), 0.025),
      roughness: 0.31,
      metalness: 0.0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    // Stud caps sit above the body plane on the 20 LDU grid. Give their existing
    // top triangles a small enamel glint without adding geometry or draw calls.
    m.onBeforeCompile = shader => {
      shader.uniforms.bodyTop = { value: bodyTop };
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
        uniform float bodyTop;
        varying float studCap;
        varying vec2 studPlane;`).replace("#include <begin_vertex>", `#include <begin_vertex>
        studCap = step(position.y + 0.5, bodyTop) * step(0.98, abs(normal.y));
        studPlane = (modelMatrix * vec4(position, 1.0)).xz;`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
        varying float studCap;
        varying vec2 studPlane;`).replace("#include <opaque_fragment>", `
        vec2 offset = (mod(studPlane, 20.0) - vec2(7.7, 11.8)) / vec2(2.3, 1.45);
        float glint = studCap * (1.0 - smoothstep(0.2, 1.0, length(offset)));
        outgoingLight = mix(outgoingLight, vec3(1.0, 0.96, 0.84), 0.55 * glint);
        #include <opaque_fragment>`);
    };
    if (ghost) {
      m.transparent = true;
      m.opacity = 0.34;
      m.depthWrite = false;
    }
    if (highlight) {
      // brighten in the brick's own colour (no hue shift: the child must recognise the colour)
      m.emissive = new THREE.Color(hex);
      m.emissiveIntensity = 0.3;
    }
    matCache.set(key, m);
  }
  return m;
}

export function edgeMaterial(colour: number, highlight = false, ghost = false): THREE.LineBasicMaterial {
  const key = `e${colour}${ghost ? "g" : ""}${highlight ? "h" : ""}`;
  let m = matCache.get(key) as THREE.LineBasicMaterial | undefined;
  if (!m) {
    // Single-pixel lines stay crisp at thumbnail size. Tint them with the plastic hue.
    const contour = new THREE.Color(colourHex(colour)).lerp(new THREE.Color("#302b3b"), 0.76);
    m = new THREE.LineBasicMaterial({
      color: highlight ? new THREE.Color("#a85d00") : contour,
      transparent: ghost,
      opacity: ghost ? 0.34 : 1,
      depthWrite: !ghost,
    });
    matCache.set(key, m);
  }
  return m;
}

/** Highlight materials share one pulse value; call every frame while highlights are visible. */
export function pulseHighlights(t: number) {
  const w = 0.5 + 0.5 * Math.sin(t * 4);
  for (const [k, m] of matCache) if (k.startsWith("s") && k.endsWith("h")) (m as THREE.MeshStandardMaterial).emissiveIntensity = 0.12 + 0.3 * w;
  haloMat.opacity = 0.12 + 0.18 * w;
}

const haloMat = new THREE.MeshBasicMaterial({ color: "#ffb300", transparent: true, opacity: 0.35, side: THREE.BackSide, depthWrite: false });

/** A glowing shell around a highlighted part (slightly larger box, back faces only). */
function halo(bounds: THREE.Box3): THREE.Mesh {
  const b = bounds.clone().expandByScalar(2);
  const size = b.getSize(new THREE.Vector3());
  const g = new THREE.BoxGeometry(size.x, size.y, size.z);
  const m = new THREE.Mesh(g, haloMat);
  b.getCenter(m.position);
  m.renderOrder = 2;
  return m;
}

export interface PartObject extends THREE.Group {
  userData: { part: string; bounds: THREE.Box3; basePos: THREE.Vector3 };
}

export async function makePartObject(p: RenderPlacement, highlight = false): Promise<PartObject> {
  const g = await loadPartGeom(p.part);
  const bodyTop = catalog().partById.get(p.part)?.bbox.topY ?? 0;
  const mats: THREE.Material[] = [surfaceMaterial(p.colour, highlight, p.ghost, bodyTop), ...g.fixed.map((f) => surfaceMaterial(f.colour, highlight, p.ghost, bodyTop))];
  const mesh = new THREE.Mesh(g.geometry, mats);
  const lines = new THREE.LineSegments(g.edges, edgeMaterial(p.colour, highlight, p.ghost));
  const obj = new THREE.Group() as PartObject;
  obj.add(mesh, lines);
  if (highlight) obj.add(halo(g.bounds));
  const m = p.mat;
  const M = new THREE.Matrix4().set(m[0], m[1], m[2], p.pos[0], m[3], m[4], m[5], p.pos[1], m[6], m[7], m[8], p.pos[2], 0, 0, 0, 1);
  M.decompose(obj.position, obj.quaternion, obj.scale);
  obj.userData = { part: p.part, bounds: g.bounds, basePos: obj.position.clone() };
  return obj;
}

/** Root group converting LDraw (y down) into three.js (y up). */
export function ldrawRoot(): THREE.Group {
  const root = new THREE.Group();
  root.rotation.x = Math.PI;
  return root;
}

export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xfff9ed, 0xb5a48e, 1.42));
  const key = new THREE.DirectionalLight(0xfff2d5, 2.26);
  key.position.set(-1.1, 1.65, 1.35);
  const rim = new THREE.DirectionalLight(0xe9f4ff, 0.85);
  rim.position.set(1.4, 1.1, -0.6);
  scene.add(key, rim);
}
