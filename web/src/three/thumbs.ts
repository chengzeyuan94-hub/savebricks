// Offscreen thumbnails: one shared WebGL renderer, results cached as data URLs.
import * as THREE from "three";
import { addLights, ldrawRoot, makePartObject } from "./meshes";
import type { RenderPlacement } from "../types";

const SIZE = 256;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const cache = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

function setup() {
  if (renderer) return;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  addLights(scene);
  camera = new THREE.PerspectiveCamera(28, 1, 1, 100000);
}

async function render(placements: RenderPlacement[], view: "part" | "model"): Promise<string> {
  setup();
  const root = ldrawRoot();
  const objs = await Promise.all(placements.map((p) => makePartObject(p)));
  objs.forEach((o) => root.add(o));
  scene.add(root);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const dir = view === "part" ? new THREE.Vector3(0.9, 0.85, 1.25) : new THREE.Vector3(0.75, 0.75, 1.2);
  dir.normalize();
  const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.02;
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.near = dist / 20;
  camera.far = dist * 4;
  camera.updateProjectionMatrix();
  camera.lookAt(sphere.center);
  renderer!.render(scene, camera);
  const url = renderer!.domElement.toDataURL("image/webp", 0.93);
  scene.remove(root);
  return url;
}

function enqueue(key: string, fn: () => Promise<string>): Promise<string> {
  let p = cache.get(key);
  if (!p) {
    p = queue.then(fn, fn);
    queue = p.catch(() => undefined);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

const IDENT: RenderPlacement["mat"] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function partThumb(part: string, colour: number): Promise<string> {
  return enqueue(`p:${part}:${colour}`, () => render([{ part, colour, pos: [0, 0, 0], mat: IDENT }], "part"));
}

export function modelThumb(key: string, placements: RenderPlacement[]): Promise<string> {
  return enqueue(`m:${key}`, () => render(placements, "model"));
}
