// Stable poses and the two scene layouts ("spread": no overlap, all on the ground;
// "crowded": sequential drop onto a height map, raised and tilted where it overlaps earlier parts).
import * as THREE from "three";
import type { PartAsset } from "./assets";
import { Rng } from "./rng";

export type PoseName = "up" | "down" | "side";
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

/** Stable rest orientations: studs up, upside down, on each long / short side. */
export function poseQuat(pose: PoseName, rng: Rng): { q: THREE.Quaternion; variant: string } {
  const q = new THREE.Quaternion();
  if (pose === "up") return { q, variant: "up" };
  if (pose === "down") return { q: q.setFromAxisAngle(X, Math.PI), variant: "down" };
  const v = rng.pick(["+x", "-x", "+z", "-z"]);
  const ax = v[1] === "x" ? X : Z;
  q.setFromAxisAngle(ax, (v[0] === "+" ? 1 : -1) * Math.PI / 2);
  return { q, variant: "side" + v };
}

export function samplePose(rng: Rng, part: PartAsset): PoseName {
  // flat parts (plates/tiles) rarely stand on edge in a pile
  const s = part.box.getSize(new THREE.Vector3());
  const flat = s.y < 0.3 * Math.max(s.x, s.z);
  return rng.weighted<PoseName>(["up", "down", "side"], flat ? [0.62, 0.28, 0.1] : [0.5, 0.22, 0.28]);
}

export interface Placed {
  part: PartAsset;
  pose: PoseName;
  quat: THREE.Quaternion;     // full rotation (tilt * yaw * pose)
  pos: THREE.Vector3;         // world position of the part origin
  yawDeg: number;
  tiltDeg: number;
}

/** World AABB of a part's local box under rotation q (exact for the box corners). */
export function rotatedBox(part: PartAsset, q: THREE.Quaternion): THREE.Box3 {
  const b = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? part.box.max.x : part.box.min.x, i & 2 ? part.box.max.y : part.box.min.y, i & 4 ? part.box.max.z : part.box.min.z).applyQuaternion(q);
    b.expandByPoint(v);
  }
  return b;
}

// ---- 2D oriented rectangles (footprints) for the spread layout
interface Rect { cx: number; cz: number; hx: number; hz: number; a: number }
function rectAxes(r: Rect): [number, number, number, number] { const c = Math.cos(r.a), s = Math.sin(r.a); return [c, s, -s, c]; }
function rectsOverlap(p: Rect, q: Rect, margin: number): boolean {
  const ap = rectAxes(p), aq = rectAxes(q);
  const dx = q.cx - p.cx, dz = q.cz - p.cz;
  for (const [ux, uz] of [[ap[0], ap[1]], [ap[2], ap[3]], [aq[0], aq[1]], [aq[2], aq[3]]]) {
    const proj = (r: Rect, a: number[]) => r.hx * Math.abs(a[0] * ux + a[1] * uz) + r.hz * Math.abs(a[2] * ux + a[3] * uz);
    if (Math.abs(dx * ux + dz * uz) > proj(p, ap) + proj(q, aq) + margin) return false;
  }
  return true;
}

export function pointInPoly(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function shrinkPoly(poly: [number, number][], f: number): [number, number][] {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return poly.map(([x, z]) => [cx + (x - cx) * f, cz + (z - cz) * f]);
}
function samplePoly(rng: Rng, poly: [number, number][]): [number, number] {
  const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  for (let i = 0; i < 200; i++) {
    const x = rng.range(x0, x1), z = rng.range(z0, z1);
    if (pointInPoly(x, z, poly)) return [x, z];
  }
  return [(x0 + x1) / 2, (z0 + z1) / 2];
}

export function layoutSpread(rng: Rng, picks: { part: PartAsset }[], region: [number, number][]): Placed[] {
  const out: Placed[] = [];
  const rects: Rect[] = [];
  for (const { part } of picks) {
    let placed = false;
    for (let attempt = 0; attempt < 60 && !placed; attempt++) {
      const pose = samplePose(rng, part);
      const { q: qp } = poseQuat(pose, rng);
      const posed = rotatedBox(part, qp);              // axis-aligned in the posed frame
      const yaw = rng.range(0, Math.PI * 2);
      const q = new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(qp);
      const [x, z] = samplePoly(rng, region);
      // footprint centre in world: rotate posed box centre offset by yaw
      const c = posed.getCenter(new THREE.Vector3()).applyAxisAngle(Y, yaw);
      const r: Rect = { cx: x + c.x, cz: z + c.z, hx: (posed.max.x - posed.min.x) / 2, hz: (posed.max.z - posed.min.z) / 2, a: -yaw };
      // a = rotation of the rect in the XZ plane: three's yaw about +Y maps local x to (cos, -sin)
      if (!pointInPoly(r.cx, r.cz, region)) continue;
      if (rects.some((o) => rectsOverlap(o, r, 1.5))) continue;
      rects.push(r);
      out.push({ part, pose, quat: q, pos: new THREE.Vector3(x, -posed.min.y, z), yawDeg: (yaw * 180) / Math.PI, tiltDeg: 0 });
      placed = true;
    }
  }
  return out;
}

// ---- crowded: sequential drop on a height map
class HeightMap {
  readonly h: Float32Array;
  constructor(readonly x0: number, readonly z0: number, readonly n: number, readonly m: number, readonly cell: number) { this.h = new Float32Array(n * m); }
  idx(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.n || j >= this.m ? -1 : j * this.n + i;
  }
  get(x: number, z: number): number { const k = this.idx(x, z); return k < 0 ? 0 : this.h[k]; }
  raise(x: number, z: number, y: number) {
    const i0 = Math.floor((x - this.x0) / this.cell), j0 = Math.floor((z - this.z0) / this.cell);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= this.n || j >= this.m) continue;
      const k = j * this.n + i;
      // neighbours get the height only where the point is close to their centre (keeps edges crisp)
      const cxx = this.x0 + (i + 0.5) * this.cell, czz = this.z0 + (j + 0.5) * this.cell;
      if ((di || dj) && Math.hypot(cxx - x, czz - z) > this.cell * 0.9) continue;
      if (y > this.h[k]) this.h[k] = y;
    }
  }
}

export function layoutCrowded(rng: Rng, picks: { part: PartAsset }[], region: [number, number][], opts: { clusters: number; clusterSigma: number; clusterShare: number; maxTiltDeg: number; maxHeight: number; tries: number }): Placed[] {
  const xs = region.map((p) => p[0]), zs = region.map((p) => p[1]);
  const pad = 200;
  const x0 = Math.min(...xs) - pad, z0 = Math.min(...zs) - pad;
  const cell = 4;
  const hm = new HeightMap(x0, z0, Math.ceil((Math.max(...xs) + pad - x0) / cell), Math.ceil((Math.max(...zs) + pad - z0) / cell), cell);
  const centres = Array.from({ length: opts.clusters }, () => samplePoly(rng, shrinkPoly(region, 0.8)));
  const out: Placed[] = [];
  const v = new THREE.Vector3();
  const maxTilt = (opts.maxTiltDeg * Math.PI) / 180;
  for (const { part } of picks) {
    const pose = samplePose(rng, part);
    const { q: qp } = poseQuat(pose, rng);
    const yaw = rng.range(0, Math.PI * 2);
    let q = new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(qp);
    // a falling piece slides into gaps: among a few candidate spots take the one with the lowest
    // support; give up on the piece if even that is above the heap height limit
    let best: number[] | null = null;
    const bx = rotatedBox(part, q);
    const ex = (bx.max.x - bx.min.x) / 2, ez = (bx.max.z - bx.min.z) / 2;
    const cx = (bx.max.x + bx.min.x) / 2, cz = (bx.max.z + bx.min.z) / 2;
    const s = part.samples;
    const np = s.length / 3;
    for (let t = 0; t < opts.tries; t++) {
      let x: number, z: number;
      if (centres.length && rng.chance(opts.clusterShare)) {
        const c = rng.pick(centres);
        x = c[0] + rng.normal() * opts.clusterSigma; z = c[1] + rng.normal() * opts.clusterSigma;
      } else [x, z] = samplePoly(rng, region);
      let hxp = 0, hxn = 0, hzp = 0, hzn = 0, hmax = 0;
      for (let i = 0; i < np; i++) {
        v.set(s[3 * i], s[3 * i + 1], s[3 * i + 2]).applyQuaternion(q);
        const hh = hm.get(x + v.x, z + v.z);
        if (hh > hmax) hmax = hh;
        if (v.x > cx + ex * 0.3) hxp = Math.max(hxp, hh); else if (v.x < cx - ex * 0.3) hxn = Math.max(hxn, hh);
        if (v.z > cz + ez * 0.3) hzp = Math.max(hzp, hh); else if (v.z < cz - ez * 0.3) hzn = Math.max(hzn, hh);
      }
      if (!best || hmax < best[2]) best = [x, z, hmax, hxp, hxn, hzp, hzn];
      if (hmax < 0.5) break;
    }
    if (!best || best[2] > opts.maxHeight) continue;
    const [x, z, hmax, hxp, hxn, hzp, hzn] = best;
    let tiltDeg = 0;
    if (hmax > 0.5) {
      const clamp = (a: number) => Math.max(-maxTilt, Math.min(maxTilt, a));
      const az = clamp(Math.atan2(hxp - hxn, 2 * ex) + rng.range(-0.06, 0.06));   // about Z: +x side up
      const ax = clamp(-Math.atan2(hzp - hzn, 2 * ez) + rng.range(-0.06, 0.06));  // about X: +z side up
      const qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, 0, az, "XZY"));
      q = qt.multiply(q);
      tiltDeg = (Math.acos(Math.min(1, Math.cos(ax) * Math.cos(az))) * 180) / Math.PI;
    }
    // lift so that every sample point is above the height map and the ground
    let lift = -Infinity;
    const world: number[] = [];
    for (let i = 0; i < np; i++) {
      v.set(s[3 * i], s[3 * i + 1], s[3 * i + 2]).applyQuaternion(q);
      world.push(v.x, v.y, v.z);
      const need = Math.max(0, hm.get(x + v.x, z + v.z)) - v.y;
      if (need > lift) lift = need;
    }
    for (let i = 0; i < np; i++) hm.raise(x + world[3 * i], z + world[3 * i + 2], world[3 * i + 1] + lift);
    out.push({ part, pose, quat: q, pos: new THREE.Vector3(x, lift, z), yawDeg: (yaw * 180) / Math.PI, tiltDeg });
  }
  return out;
}
