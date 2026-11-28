import { worldShape } from "@core/geometry";
import { catalog, colourHex } from "../catalog";
import type { Model } from "../types";

/** Adaptive drawings are tiled with rectangular bricks/plates. Show their actual layout while meshes load. */
export function modelPreview(model: Model): string {
  const parts = catalog().partById;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  function project(x: number, z: number, plates: number) {
    const u = (x - z) * 10, v = (x + z) * 5 - plates * 4;
    minX = Math.min(minX, u); minY = Math.min(minY, v);
    maxX = Math.max(maxX, u); maxY = Math.max(maxY, v);
    return [u, v];
  }
  const faces = model.steps.flat().sort((a, b) => a.layer - b.layer || (a.x + a.z) - (b.x + b.z)).map(p => {
    const part = parts.get(p.part);
    if (!part) return "";
    const { W, D, top } = worldShape(part, p);
    const bottom = p.layer, y = bottom + part.h, x = p.x + W, z = p.z + D;
    const back = project(p.x, p.z, y), right = project(x, p.z, y);
    const front = project(x, z, y), left = project(p.x, z, y);
    const baseFront = project(x, z, bottom);
    const rightFace = [right, front, baseFront, project(x, p.z, bottom)].join(" ");
    const leftFace = [left, front, baseFront, project(p.x, z, bottom)].join(" ");
    const fill = colourHex(p.colour === "any" ? 71 : p.colour);
    const studs = top.map(([sx, sz]) => {
      const [cx, cy] = project(sx + .5, sz + .5, y);
      return `<ellipse cx="${cx}" cy="${cy - 1}" rx="3.7" ry="2" />`;
    }).join("");
    return `<g fill="${fill}">
      <polygon points="${rightFace}"/><polygon points="${rightFace}" fill="#000" fill-opacity=".24"/>
      <polygon points="${leftFace}"/><polygon points="${leftFace}" fill="#000" fill-opacity=".1"/>
      <polygon points="${back} ${right} ${front} ${left}"/>${studs}</g>`;
  }).join("");
  if (!faces) return "";
  const bounds = [minX - 8, minY - 8, maxX - minX + 16, maxY - minY + 16].join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds}" stroke="#423b36" stroke-opacity=".5" stroke-width=".65" stroke-linejoin="round">${faces}</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
