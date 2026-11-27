// Loads the catalogue, colours, mesh pack, distractor mesh pack and LDConfig colours, and turns
// them into three.js geometries in three.js coordinates (LDraw (x, y, z) -> (x, -y, -z), +Y up).
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface MeshInfo {
  file: string; tris: number; edges: number;
  fixed: { colour: number; start: number; count: number }[];
  bounds: { min: number[]; max: number[] };
  name?: string; group?: string; colours?: number[] | "any";
}
export interface PartAsset {
  key: string;            // "3001" or "other:3626c"
  id: string;             // mould id / ldraw stem
  distractor: boolean;
  group: string;          // catalogue kind or distractor group
  geo: THREE.BufferGeometry;      // three.js coords, groups: 0 = colour 16, 1.. = fixed colours
  fixed: number[];                // LDraw colour of each extra group
  box: THREE.Box3;                // local bounds (three.js coords)
  positions: Float32Array;        // vertex positions (three.js coords) for exact projection
  samples: Float32Array;          // lattice of points filling the local box (placement)
  colours: number[] | "any";
}
export interface LColour { code: number; name: string; rgb: string; alpha: number; metal: boolean; trans: boolean }

export interface Assets {
  parts: PartAsset[];          // catalogue parts
  distractors: PartAsset[];
  byKey: Map<string, PartAsset>;
  catColours: number[];        // catalogue colour codes
  colours: Map<number, LColour>;   // every LDConfig colour
}

async function json(url: string) { const r = await fetch(url); if (!r.ok) throw new Error(url + " " + r.status); return r.json(); }

function buildPart(key: string, id: string, distractor: boolean, group: string, info: MeshInfo, f: Float32Array): PartAsset {
  const n = info.tris * 9;
  const pos = new Float32Array(n);
  for (let i = 0; i < n; i += 3) { pos[i] = f[i]; pos[i + 1] = -f[i + 1]; pos[i + 2] = -f[i + 2]; }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo = toCreasedNormals(geo, (38 * Math.PI) / 180);
  const fixedStart = info.fixed.length ? info.fixed[0].start : info.tris;
  geo.addGroup(0, fixedStart * 3, 0);
  info.fixed.forEach((fx, k) => geo.addGroup(fx.start * 3, fx.count * 3, k + 1));
  const mn = info.bounds.min, mx = info.bounds.max;
  const box = new THREE.Box3(new THREE.Vector3(mn[0], -mx[1], -mx[2]), new THREE.Vector3(mx[0], -mn[1], -mn[2]));
  // placement lattice: points every <= 5 LDU through the whole local box
  const size = box.getSize(new THREE.Vector3());
  const nx = Math.max(2, Math.ceil(size.x / 5) + 1), ny = Math.max(2, Math.ceil(size.y / 5) + 1), nz = Math.max(2, Math.ceil(size.z / 5) + 1);
  const samples = new Float32Array(nx * ny * nz * 3);
  let k = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let l = 0; l < nz; l++) {
    samples[k++] = box.min.x + (size.x * i) / (nx - 1);
    samples[k++] = box.min.y + (size.y * j) / (ny - 1);
    samples[k++] = box.min.z + (size.z * l) / (nz - 1);
  }
  return { key, id, distractor, group, geo, fixed: info.fixed.map((x) => x.colour), box, positions: pos, samples, colours: info.colours ?? "any" };
}

function parseLDConfig(text: string): Map<number, LColour> {
  const out = new Map<number, LColour>();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^0\s+!COLOUR\s+(\S+)\s+CODE\s+(\d+)\s+VALUE\s+(#[0-9A-Fa-f]{6})\s+EDGE\s+(#[0-9A-Fa-f]{6})(.*)$/);
    if (!m) continue;
    const rest = m[5];
    const am = rest.match(/ALPHA\s+(\d+)/);
    const alpha = am ? Number(am[1]) / 255 : 1;
    out.set(Number(m[2]), { code: Number(m[2]), name: m[1], rgb: m[3], alpha, trans: alpha < 1, metal: /METAL|CHROME|PEARLESCENT/.test(rest) });
  }
  return out;
}

export async function loadAssets(): Promise<Assets> {
  const [parts, cols, idx, didx, ldc] = await Promise.all([
    json("/catalog/parts.json"), json("/catalog/colours.json"), json("/web/public/meshes/index.json"),
    json("/render/synth/distractors/index.json"), fetch("/ldraw/LDConfig.ldr").then((r) => r.text()),
  ]);
  const load = async (base: string, info: MeshInfo) => new Float32Array(await (await fetch(`${base}/${info.file}`)).arrayBuffer());
  const catParts: PartAsset[] = await Promise.all(parts.parts.map(async (p: any) => {
    const info: MeshInfo = idx.parts[p.id];
    return buildPart(p.id, p.id, false, p.kind, info, await load("/web/public/meshes", info));
  }));
  const dParts: PartAsset[] = await Promise.all(Object.entries(didx.parts as Record<string, MeshInfo>).map(async ([id, info]) =>
    buildPart("other:" + id, id, true, info.group ?? "misc", info, await load("/render/synth/distractors", info))));
  const byKey = new Map<string, PartAsset>();
  for (const p of [...catParts, ...dParts]) byKey.set(p.key, p);
  return { parts: catParts, distractors: dParts, byKey, catColours: cols.colours.map((c: any) => c.code), colours: parseLDConfig(ldc) };
}
