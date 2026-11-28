// Interactive 3D viewer: OrbitControls, highlighted step pieces with drop-in animation,
// automatic camera turn when the new pieces would be hidden.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Icon } from "../design/UI";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { addLights, ldrawRoot, loadPartGeom, makePartObject, pulseHighlights, type PartObject } from "./meshes";
import type { RenderPlacement } from "../types";

export interface ViewerProps {
  placements: RenderPlacement[];
  /** indices into placements to highlight + animate (the current step) */
  highlight?: number[];
  /** extent used for framing (so the camera does not jump between steps) */
  frame?: RenderPlacement[];
  autoRotate?: boolean;
  resettable?: boolean;
  /** The photo finder covers the model. Let the renderer sleep behind it. */
  paused?: boolean;
  autoCamera?: boolean;
  className?: string;
  testId?: string;
  onAutoTurn?: () => void;
}

const AZ_CANDIDATES = 8;
const DROP = 70; // LDU above the final position
const DROP_MS = 550;
const PULSE_MS = 2500;

export function Viewer3D(props: ViewerProps) {
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    root: THREE.Group;
    framed: boolean;
    anim: { obj: PartObject; t0: number }[];
    turn: { from: number; to: number; t0: number } | null;
    raf: number;
    gen: number;
    highlighted: boolean;
    pulseUntil: number;
    autoRotate: boolean;
    paused: boolean;
    requestFrame: () => void;
  } | null>(null);

  // one-time setup
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    addLights(scene);
    const camera = new THREE.PerspectiveCamera(32, 1, 1, 100000);
    const controls = new OrbitControls(camera, renderer.domElement);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    controls.enableDamping = !motion.matches;
    controls.enablePan = false;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI * 0.62;
    const root = ldrawRoot();
    scene.add(root);
    let inViewport = true;
    let interacting = false;
    const s: NonNullable<typeof st.current> = {
      renderer, scene, camera, controls, root, framed: false, anim: [], turn: null,
      raf: 0, gen: 0, highlighted: false, pulseUntil: 0, autoRotate: false, paused: false, requestFrame,
    };
    st.current = s;
    function requestFrame() {
      if (!s.raf && inViewport && !s.paused && !document.hidden) s.raf = requestAnimationFrame(tick);
    }

    const resize = () => {
      const w = el.clientWidth || 300, h = el.clientHeight || 300;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      requestFrame();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    function tick(now: number) {
      s.raf = 0;
      if (!inViewport || s.paused || document.hidden) return;
      if (s.anim.length) {
        s.anim = s.anim.filter((a) => {
          const k = motion.matches ? 1 : Math.min(1, Math.max(0, (now - a.t0) / DROP_MS));
          const e = 1 - Math.pow(1 - k, 3);
          a.obj.position.copy(a.obj.userData.basePos);
          a.obj.position.y -= DROP * (1 - e); // LDraw -Y is up
          a.obj.visible = motion.matches || now >= a.t0;
          return k < 1;
        });
      }
      if (s.turn) {
        const k = motion.matches ? 1 : Math.min(1, Math.max(0, (now - s.turn.t0) / 700));
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        setAzimuth(s.camera, s.controls, s.turn.from + (s.turn.to - s.turn.from) * e);
        if (k >= 1) s.turn = null;
      }
      const pulsing = s.highlighted && !motion.matches && now < s.pulseUntil;
      if (s.highlighted) pulseHighlights(pulsing ? now / 1000 : 0);
      controls.autoRotate = s.autoRotate && !motion.matches;
      // OrbitControls emits "change" while position, orientation or target moves
      // beyond its epsilon. Each such update requests the next damping frame.
      controls.update();
      renderer.render(scene, camera);
      if (interacting || controls.autoRotate || s.turn || s.anim.length || pulsing) requestFrame();
    }
    const start = () => { interacting = true; s.turn = null; requestFrame(); };
    const end = () => { interacting = false; s.pulseUntil = performance.now() + PULSE_MS; requestFrame(); };
    controls.addEventListener("start", start);
    controls.addEventListener("change", requestFrame);
    controls.addEventListener("end", end);
    const onMotion = () => {
      controls.enableDamping = !motion.matches;
      requestFrame();
    };
    motion.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", requestFrame);
    const visibility = new IntersectionObserver(([entry]) => { inViewport = entry.isIntersecting; requestFrame(); });
    visibility.observe(el);
    return () => {
      s.gen++;
      cancelAnimationFrame(s.raf);
      ro.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", requestFrame);
      motion.removeEventListener("change", onMotion);
      controls.removeEventListener("start", start);
      controls.removeEventListener("change", requestFrame);
      controls.removeEventListener("end", end);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      st.current = null;
    };
  }, []);

  useEffect(() => {
    const s = st.current!;
    s.autoRotate = !!props.autoRotate;
    s.controls.autoRotateSpeed = 2.2;
    if (s.paused && !props.paused) s.pulseUntil = performance.now() + PULSE_MS;
    s.paused = !!props.paused;
    s.requestFrame();
  }, [props.autoRotate, props.paused]);

  // (re)build content
  useEffect(() => {
    const s = st.current!;
    const gen = ++s.gen;
    const hl = new Set(props.highlight ?? []);
    (async () => {
      const objs = await Promise.all(props.placements.map((p, i) => makePartObject(p, hl.has(i))));
      if (gen !== s.gen) return;
      s.root.clear();
      objs.forEach((o) => s.root.add(o));
      s.root.updateMatrixWorld(true);
      if (!s.framed) {
        const box = new THREE.Box3().setFromObject(s.root);
        if (props.frame?.length) box.union(await placementsBox(props.frame));
        if (gen !== s.gen) return;
        frameCamera(s.camera, s.controls, box);
        s.controls.saveState();
        s.framed = true;
      }
      const now = performance.now();
      s.highlighted = hl.size > 0;
      s.pulseUntil = now + PULSE_MS;
      s.anim = [];
      s.turn = null;
      let n = 0;
      objs.forEach((o, i) => {
        if (hl.has(i)) {
          s.anim.push({ obj: o, t0: now + 120 * n++ });
          o.position.y -= DROP;
          o.visible = false;
        }
      });
      if (props.autoCamera && hl.size) {
        const target = bestAzimuth(s.camera, s.controls, objs, hl);
        if (target !== null) {
          const from = getAzimuth(s.camera, s.controls);
          let to = target;
          while (to - from > Math.PI) to -= 2 * Math.PI;
          while (to - from < -Math.PI) to += 2 * Math.PI;
          s.turn = { from, to, t0: performance.now() };
          const w = window as unknown as { __pinshaAutoTurns?: number };
          w.__pinshaAutoTurns = (w.__pinshaAutoTurns ?? 0) + 1;
          props.onAutoTurn?.();
        }
      }
      s.requestFrame();
    })();
  }, [props.placements, props.frame, props.highlight, props.autoCamera, props.onAutoTurn]);

  function resetView() {
    const s = st.current;
    if (!s?.framed) return;
    s.turn = null;
    // Flush the residual orbit delta before restoring the saved model framing.
    const damping = s.controls.enableDamping;
    s.controls.enableDamping = false;
    s.controls.update();
    s.controls.reset();
    s.controls.enableDamping = damping;
    s.pulseUntil = performance.now() + PULSE_MS;
    s.requestFrame();
  }
  return <div ref={host} className={`viewer ${props.className ?? ""}`} data-testid={props.testId}>
    {props.resettable && <button type="button" className="kit-reset-view" onClick={resetView}>
      <Icon name="rotate" size={19} />回正视角
    </button>}
  </div>;
}

/** three.js world box of placements (LDraw → three: rotate π about X). */
async function placementsBox(ps: RenderPlacement[]): Promise<THREE.Box3> {
  const box = new THREE.Box3();
  const flip = new THREE.Matrix4().makeRotationX(Math.PI);
  await Promise.all(
    ps.map(async (p) => {
      const g = await loadPartGeom(p.part);
      const m = p.mat;
      const M = new THREE.Matrix4().set(m[0], m[1], m[2], p.pos[0], m[3], m[4], m[5], p.pos[1], m[6], m[7], m[8], p.pos[2], 0, 0, 0, 1);
      box.union(g.bounds.clone().applyMatrix4(flip.clone().multiply(M)));
    }),
  );
  return box;
}

function frameCamera(camera: THREE.PerspectiveCamera, controls: OrbitControls, box: THREE.Box3) {
  if (box.isEmpty()) box.set(new THREE.Vector3(-40, 0, -40), new THREE.Vector3(40, 40, 40));
  const center = box.getCenter(new THREE.Vector3());
  const vf = THREE.MathUtils.degToRad(camera.fov);
  const tv = Math.tan(vf / 2), th = tv * camera.aspect;
  const dir = new THREE.Vector3(0.75, 0.75, 1.2).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, dir).normalize();
  const camUp = new THREE.Vector3().crossVectors(dir, right).normalize();
  // smallest distance along `dir` at which every box corner is inside the frustum
  let dist = 60;
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center);
    const along = c.dot(dir);
    dist = Math.max(dist, along + Math.abs(c.dot(right)) / th, along + Math.abs(c.dot(camUp)) / tv);
  }
  dist *= 1.12;
  const sphere = { center };
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.near = dist / 50;
  camera.far = dist * 10;
  camera.updateProjectionMatrix();
  controls.minDistance = dist * 0.35;
  controls.maxDistance = dist * 2.5;
  controls.update();
}

function getAzimuth(camera: THREE.Camera, controls: OrbitControls) {
  const v = camera.position.clone().sub(controls.target);
  return Math.atan2(v.x, v.z);
}

function setAzimuth(camera: THREE.Camera, controls: OrbitControls, az: number) {
  const v = camera.position.clone().sub(controls.target);
  const sph = new THREE.Spherical().setFromVector3(v);
  sph.theta = az;
  camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
  camera.lookAt(controls.target);
}

/** World-space box of a part object (from its mesh-pack bounds). */
function worldBox(o: PartObject, final = true): THREE.Box3 {
  const saved = o.position.clone();
  if (final) o.position.copy(o.userData.basePos);
  o.updateMatrixWorld(true);
  const b = o.userData.bounds.clone().applyMatrix4(o.matrixWorld);
  o.position.copy(saved);
  o.updateMatrixWorld(true);
  return b;
}

/** Fraction of sample points on the new pieces that are visible from `eye` (box occlusion). */
function visibility(eye: THREE.Vector3, boxes: THREE.Box3[], hl: Set<number>): number {
  let seen = 0, total = 0;
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  for (const i of hl) {
    const b = boxes[i];
    const size = b.getSize(new THREE.Vector3());
    const pts: THREE.Vector3[] = [];
    for (let axis = 0; axis < 3; axis++)
      for (const side of [0, 1])
        for (const u of [0.2, 0.5, 0.8])
          for (const v of [0.2, 0.5, 0.8]) {
            const p = new THREE.Vector3();
            const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3;
            p.setComponent(axis, b.min.getComponent(axis) + side * size.getComponent(axis));
            p.setComponent(a1, b.min.getComponent(a1) + u * size.getComponent(a1));
            p.setComponent(a2, b.min.getComponent(a2) + v * size.getComponent(a2));
            pts.push(p);
          }
    for (const p of pts) {
      total++;
      const d = p.distanceTo(eye);
      ray.set(eye, p.clone().sub(eye).normalize());
      let best = Infinity, who = -1;
      boxes.forEach((bb, j) => {
        const shrunk = j === i ? bb : bb.clone().expandByScalar(-0.5);
        if (ray.intersectBox(shrunk, hit)) {
          const t = hit.distanceTo(eye);
          if (t < best) {
            best = t;
            who = j;
          }
        }
      });
      if (who === i && Math.abs(best - d) < 1.5) seen++;
    }
  }
  return total ? seen / total : 1;
}

/** Returns a better azimuth when the new pieces are mostly hidden from the current view, else null. */
function bestAzimuth(camera: THREE.Camera, controls: OrbitControls, objs: PartObject[], hl: Set<number>): number | null {
  const boxes = objs.map((o) => worldBox(o));
  const cur = getAzimuth(camera, controls);
  const v = camera.position.clone().sub(controls.target);
  const sph = new THREE.Spherical().setFromVector3(v);
  const eyeAt = (az: number) =>
    controls.target.clone().add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(sph.radius, sph.phi, az)));
  const curVis = visibility(camera.position.clone(), boxes, hl);
  let best = cur, bestVis = curVis;
  for (let k = 0; k < AZ_CANDIDATES; k++) {
    const az = (k / AZ_CANDIDATES) * Math.PI * 2 - Math.PI;
    const vis = visibility(eyeAt(az), boxes, hl);
    if (vis > bestVis + 1e-6) {
      bestVis = vis;
      best = az;
    }
  }
  // the 3 most visible box faces of a fully exposed piece are ≈ half the samples
  if (curVis >= 0.3 || bestVis < curVis * 1.25 + 0.02) return null;
  return best;
}
