import { matchInventory } from "./recommend";
import { assignDetections, inventory, needsShapeReview, type ActivePlan, type AppState } from "./state";
import type { InventoryItem } from "./types";

/** Keep earlier steps in place. Their physical IDs and hand-added stock cannot be picked again. */
export function rematchBuild(state: AppState, plan: ActivePlan, start: number): ActivePlan {
  const { model } = plan;
  const stockStart = plan.stockStartStep ?? 0;
  const usedIds = [...state.consumedDetections];
  const usedManual = [...state.consumedAdded];
  let priorExposurePieces = 0;
  model.steps.slice(0, start).forEach((row, si) => row.forEach((piece, pi) => {
    if (!plan.match.assigned[si][pi]) return;
    if (si < stockStart) { priorExposurePieces++; return; }
    const id = plan.detFor[si][pi];
    if (id) usedIds.push(id);
    else usedManual.push({ part: piece.part, colour: plan.match.assignment[si][pi], count: 1 });
  }));
  const supply = { ...state, consumedDetections: usedIds, consumedAdded: usedManual };
  const remaining = start === 0 ? model : {
    ...model, steps: model.steps.slice(start),
    colourPolicy: model.colourPolicy && {
      ...model.colourPolicy, placementRegions: model.colourPolicy.placementRegions.slice(start),
    },
  };
  const fresh = matchInventory(remaining, inventory(supply));
  const detFor = [...plan.detFor.slice(0, start), ...assignDetections(supply, remaining, fresh)];
  const assignment = [...plan.match.assignment.slice(0, start), ...fresh.assignment];
  const assigned = [...plan.match.assigned.slice(0, start), ...fresh.assigned];

  // Rebuild the full BOM, including earlier steps the builder chose to skip.
  const missing = new Map<string, InventoryItem>();
  let pieces = 0, owned = 0, exact = 0;
  model.steps.forEach((row, si) => row.forEach((piece, pi) => {
    pieces++;
    const colour = assignment[si][pi];
    if (assigned[si][pi]) {
      owned++;
      if (piece.colour === "any" || piece.colour === colour) exact++;
    } else {
      const key = piece.part + "|" + colour;
      const item = missing.get(key) ?? { part: piece.part, colour, count: 0 };
      item.count++;
      missing.set(key, item);
    }
  }));
  const missingCount = pieces - owned;
  const totalStock = priorExposurePieces + inventory(state).reduce((n, item) => n + item.count, 0);
  const inventoryShare = totalStock ? Math.min(1, owned / totalStock) : 0;
  const exactColourShare = pieces ? exact / pieces : 0;
  return { ...plan, detFor, match: {
    ...plan.match, assigned, assignment, pieces, missing: [...missing.values()], missingCount,
    buildable: missingCount === 0, nearlyBuildable: missingCount > 0 && missingCount <= 3,
    exactColourShare, inventoryShare, score: .6 * (pieces ? owned / pieces : 0) + .25 * inventoryShare + .15 * exactColourShare,
  } };
}

/** Stored assignments can predate a rejection or the recogniser's background-risk flag. */
export function reviewedFinderPieces(state: AppState) {
  const reviewed = new Map<string, Pick<InventoryItem, "part" | "colour"> | null>();
  for (const [id, edit] of Object.entries(state.edits)) {
    if (edit.deleted && edit.noCandidate) reviewed.set(id, null);
  }
  for (const det of state.recognition?.detections ?? []) {
    if (det.background_risk !== true) continue;
    const edit = state.edits[det.id];
    const blocked = needsShapeReview(det, edit) || edit?.deleted || (edit?.noCandidate && edit.part === undefined);
    reviewed.set(det.id, blocked ? null : { part: edit?.part ?? det.part, colour: edit?.colour ?? det.colour });
  }
  return reviewed;
}

export function refreshRejectedPlan(state: AppState, plan: ActivePlan, reviewed = reviewedFinderPieces(state)): ActivePlan {
  if (!reviewed.size) return plan;
  const first = plan.detFor.findIndex((row, step) => row.some((id, slot) => {
    if (!id) return false;
    const piece = reviewed.get(id);
    if (piece === undefined) return false;
    return !piece || piece.part !== plan.model.steps[step][slot].part || piece.colour !== plan.match.assignment[step][slot];
  }));
  return first < 0 ? plan : rematchBuild(state, plan, Math.min(plan.step, first));
}

export function rejectFoundBrick(state: AppState, id: string): Pick<AppState, "edits" | "plan" | "selected"> | undefined {
  const plan = state.plan;
  if (!plan?.detFor[plan.step]?.includes(id) || state.edits[id]?.deleted) return;
  // Unlike "none of these shapes", a non-brick belongs in none of the inventory tabs.
  // Replacing the edit also clears any former human confirmation or correction.
  const edits = { ...state.edits, [id]: { noCandidate: true, deleted: true } };
  const updated = rematchBuild({ ...state, edits }, plan, plan.step);
  return { edits, plan: updated, selected: updated };
}
