import type { Model, Placement, Rot } from "../types";

/** Place each horizontal course before the course above it; each instruction adds at most four pieces. */
export function courseSteps(courses: Map<number, Placement[]>): Placement[][] {
  const steps: Placement[][] = [];
  for (const [, pieces] of [...courses].sort(([a], [b]) => a - b)) {
    for (let i = 0; i < pieces.length; i += 4) steps.push(pieces.slice(i, i + 4));
  }
  return steps;
}

export function displayLayout() {
  const courses = new Map<number, Placement[]>();
  function add(part: string, x: number, z: number, layer: number, colour: number, region: string, rot: Rot = 0) {
    const list = courses.get(layer) ?? [];
    list.push({ part, x, z, layer, colour, region, rot });
    courses.set(layer, list);
  }
  function model(id: string, name: string, theme: string): Model {
    const steps = courseSteps(courses);
    const pieces = steps.flat().length;
    return { id, name, theme, difficulty: pieces <= 12 ? 1 : pieces <= 24 ? 2 : 3, steps };
  }
  return { add, model };
}
