// App state: one store, persisted to IndexedDB (photo blob stored separately).
import { useSyncExternalStore } from "react";
import { kvClear, kvGet, kvSet } from "./persist";
import type { Detection, DetectionEdit, InventoryItem, MatchResult, Model, Recognition } from "./types";

export type Screen = "home" | "recognizing" | "results" | "plans" | "detail" | "build" | "done";

export interface Chosen {
  key: string;
  model: Model;
  match: MatchResult;
  /** display name (adaptive: family name) and adaptive size label */
  name?: string;
  label?: string;
}

export interface ActivePlan {
  key: string;
  name?: string;
  label?: string;
  model: Model;
  match: MatchResult;
  /** detection id assigned to each placement (same shape as model.steps), null = not on photo */
  detFor: (string | null)[][];
  step: number;
}

export interface AppState {
  screen: Screen;
  photoSize?: { width: number; height: number };
  recognition?: Recognition;
  edits: Record<string, DetectionEdit>;
  added: InventoryItem[];
  /** physical bricks removed by "扣掉刚用的零件" */
  consumedDetections: string[];
  consumedAdded: InventoryItem[];
  selected?: Chosen;
  plan?: ActivePlan;
}

const initial: AppState = { screen: "home", edits: {}, added: [], consumedDetections: [], consumedAdded: [] };

let state: AppState = initial;
let photoUrl: string | null = null;
const subs = new Set<() => void>();
const LS_KEY = "pinsha-state-v1";

/** State JSON goes to localStorage synchronously (survives an immediate reload); IndexedDB as fallback. */
function save() {
  const json = JSON.stringify({ ...state, screen: state.screen === "recognizing" ? "home" : state.screen });
  try {
    localStorage.setItem(LS_KEY, json);
  } catch {
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* ignore */
    }
    void kvSet("state", JSON.parse(json));
  }
}

export function getState() {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  subs.forEach((f) => f());
  save();
}

export function useApp(): AppState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
}

export function getPhotoUrl() {
  return photoUrl;
}

export async function setPhoto(blob: Blob | null) {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = blob ? URL.createObjectURL(blob) : null;
  await kvSet("photo", blob);
}

export async function restore(): Promise<void> {
  const [idbState, photo] = await Promise.all([kvGet<AppState>("state"), kvGet<Blob | null>("photo")]);
  let s: AppState | undefined = idbState;
  try {
    const ls = localStorage.getItem(LS_KEY);
    if (ls) s = JSON.parse(ls) as AppState;
  } catch {
    /* ignore */
  }
  if (photo) photoUrl = URL.createObjectURL(photo);
  if (s) {
    state = { ...initial, ...s };
    if (state.screen === "recognizing") state.screen = state.recognition ? "results" : "home";
    if ((state.screen === "build" || state.screen === "done") && !state.plan) state.screen = "home";
    if (state.screen === "detail" && !state.selected) state.screen = state.recognition ? "plans" : "home";
  }
  subs.forEach((f) => f());
}

export async function resetAll() {
  await kvClear();
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = null;
  state = initial;
  subs.forEach((f) => f());
}

// ---- inventory derivation -------------------------------------------------------------------

export interface EffDet {
  det: Detection;
  part: string;
  colour: number;
  /** still needs a decision from the user */
  uncertain: boolean;
  deleted: boolean;
  consumed: boolean;
  edited: boolean;
}

export function effectiveDetections(s: AppState): EffDet[] {
  const used = new Set(s.consumedDetections);
  return (s.recognition?.detections ?? []).map((det) => {
    const e = s.edits[det.id] ?? {};
    const edited = e.part !== undefined || e.colour !== undefined;
    return {
      det,
      part: e.part ?? det.part,
      colour: e.colour ?? det.colour,
      // a colour pick alone does not settle an uncertain brick; a shape pick (or confirm) does
      uncertain: det.uncertain && !e.confirmed && e.part === undefined,
      deleted: !!e.deleted,
      consumed: used.has(det.id),
      edited,
    };
  });
}

export function usableDetections(s: AppState): EffDet[] {
  return effectiveDetections(s).filter((d) => !d.deleted && !d.consumed && !d.uncertain && d.part !== "other");
}

export function inventory(s: AppState): InventoryItem[] {
  const m = new Map<string, InventoryItem>();
  const add = (part: string, colour: number, n: number) => {
    const k = `${part}|${colour}`;
    const e = m.get(k) ?? { part, colour, count: 0 };
    e.count += n;
    m.set(k, e);
  };
  for (const d of usableDetections(s)) add(d.part, d.colour, 1);
  for (const a of s.added) add(a.part, a.colour, a.count);
  for (const a of s.consumedAdded) add(a.part, a.colour, -a.count);
  return [...m.values()].filter((x) => x.count > 0);
}

export function inventoryCount(s: AppState) {
  return inventory(s).reduce((t, x) => t + x.count, 0);
}

/**
 * Assign physical detections to placements (photo-find). Each detection at most once,
 * preferring high confidence and distance from the image edge.
 */
export function assignDetections(s: AppState, model: Model, match: MatchResult): (string | null)[][] {
  const img = s.recognition?.image ?? { width: 1, height: 1 };
  const minDim = Math.min(img.width, img.height);
  const quality = (d: Detection) => {
    const [x, y, w, h] = d.bbox;
    const edge = Math.min(x, y, img.width - (x + w), img.height - (y + h));
    return d.confidence + 0.5 * Math.max(0, Math.min(1, edge / (0.08 * minDim)));
  };
  const pools = new Map<string, Detection[]>();
  for (const d of usableDetections(s)) {
    const k = `${d.part}|${d.colour}`;
    (pools.get(k) ?? pools.set(k, []).get(k)!).push(d.det);
  }
  for (const p of pools.values()) p.sort((a, b) => quality(b) - quality(a));
  return model.steps.map((step, si) =>
    step.map((p, pi) => {
      if (!match.assigned[si]?.[pi]) return null;
      const pool = pools.get(`${p.part}|${match.assignment[si][pi]}`);
      return pool?.shift()?.id ?? null;
    }),
  );
}
