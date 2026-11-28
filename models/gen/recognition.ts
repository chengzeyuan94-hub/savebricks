import classes from "../../catalog/classes-23.json";
import type { Model } from "../../core/types";

export const mvpParts = new Set(classes.classes);

export function recognitionFor(steps: Model["steps"]): "mvp23" | "full" {
  return steps.flat().filter(p => !mvpParts.has(p.part)).length <= 3 ? "mvp23" : "full";
}
