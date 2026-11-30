import classes from "../../catalog/classes-23.json";
import classes41Json from "../../catalog/classes-41.json";
import { V10_NEW_MOULDS } from "../../core/library-checks";
import type { Model } from "../../core/types";

export const mvpParts = new Set(classes.classes);
export const classes41Parts = new Set(classes41Json.classes);

export function recognitionFor(steps: Model["steps"]): "mvp23" | "full" {
  return steps.flat().filter(p => !mvpParts.has(p.part)).length <= 3 ? "mvp23" : "full";
}

export function newMouldStats(steps: Model["steps"]) {
  const flat = steps.flat();
  const used = flat.filter(p => V10_NEW_MOULDS.has(p.part));
  const newMoulds = [...new Set(used.map(p => p.part))];
  const classes41Only = flat.every(p => classes41Parts.has(p.part));
  return { newMoulds, newMouldPieces: used.length, classes41Only };
}
