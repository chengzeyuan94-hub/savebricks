// Browser-side orthographic product photograph for flat pictures, using the app's real meshes.
import * as THREE from "three";
import { ldrawTransform } from "../../core/geometry";
import type { Model } from "../../core/types";
import { loadCatalog } from "../../web/src/catalog";
import { addLights, ldrawRoot, makePartObject } from "../../web/src/three/meshes";

let renderer: THREE.WebGLRenderer | undefined;
export async function drawPicture(model: Model, canvas: HTMLCanvasElement) {
  const cat = await loadCatalog();
  const root = ldrawRoot();
  const meshes = await Promise.all(model.steps.flat().map(p => {
    const { pos, matrix } = ldrawTransform(cat.partById.get(p.part)!, p);
    return makePartObject({ part: p.part, colour: p.colour === "any" ? 71 : p.colour,
      pos, mat: [...matrix] as [number,number,number,number,number,number,number,number,number] });
  }));
  root.add(...meshes);
  const scene = new THREE.Scene();
  scene.add(root); addLights(scene);
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const centre = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const half = Math.max(size.x, size.z) * 0.57;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 1, 1000);
  camera.position.copy(centre).add(new THREE.Vector3(0, 450, 0));
  camera.up.set(0, 0, -1);
  camera.lookAt(centre);
  renderer ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0xffffff);
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.render(scene, camera);
  canvas.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
}
