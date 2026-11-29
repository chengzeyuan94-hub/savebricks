// App state: one store, persisted to IndexedDB (photo blob stored separately).
import { canonicalScreen, clearHistoryAssembly, historyAssembly, previousScreen, rememberScroll, startBrowserHistory, traverseBack, type HistoryRoute } from "./browser-history";
import { createContext, useContext } from "react";
import { isMock } from "./demo-mode";
import { recognitionMode } from "./recognition-gateway";
import { kvClear, kvDelete, kvGet, kvSet, loadPhoto, savePhoto } from "./persist";
import type { Detection, DetectionEdit, InventoryItem, MatchResult, Model, Recognition, TargetChoice } from "./types";

export type Screen = "target" | "photo-guide" | "inventory" | "settings" | "works" | "home" | "recognizing" | "results" | "plans" | "detail" | "build" | "done";

export interface Chosen {
  key: string;
  model: Model;
  match: MatchResult;
  /** display name (adaptive: family name) and adaptive size label */
  name?: string;
  label?: string;
}

export interface SavedWork extends Chosen {
  /** Deduct a completed work's physical inventory at most once, including after history/reload. */
  inventoryDeducted?: boolean;
  id: string;
  completedAt: number;
}
export interface ActivePlan {
  workId?: string;
  stockStartStep?: number;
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
  target?: TargetChoice;
  reuseInventory?: boolean;
  detailReturn?: "works" | "plans" | "results";
  photoMode?: "new" | "append" | "retake" | "replace-latest";
  recognitionOrigin?: "home" | "photo-guide" | "inventory" | "build" | "results";
  consented: boolean;
  analytics: boolean;
  works: SavedWork[];
  privacyReturn?: "home" | "photo-guide";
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

const initial: AppState = { screen: "home", consented: false, analytics: false, works: [], edits: {}, added: [], consumedDetections: [], consumedAdded: [] };

let state: AppState = initial;
const photoUrls = new Map<string, string>();
// Original camera/album files are available to the editor for this visit only.
const originalUrls = new Map<string, string>();
const originalPhoto = "original";
let pending: { blob: Blob; original?: Blob; url: string; size: { width: number; height: number }; demoSource?: "upload" | "sample"; taskId?: string } | undefined;
const blobKey = (id: string) => id === originalPhoto ? "photo" : `photo:${id}`;
export type RouteMotion = "forward" | "back" | "tab" | "initial";
export interface Navigation { motion: RouteMotion; anchor?: string }
type Listener = (snapshot: AppState, navigation: Navigation) => void;
const subs = new Set<Listener>();
// Identity changes on every navigation, including leave-and-return while a lazy page is pending.
let navigation: Navigation = { motion: "initial" };
export const getNavigation = () => navigation;
export const AppSnapshot = createContext<AppState>(initial);

export function subscribeApp(listener: Listener) {
  subs.add(listener);
  return () => { subs.delete(listener); };
}

function notify() {
  subs.forEach(listener => listener(state, navigation));
}
const LS_KEY = "pinsha-state-v1";

/** State JSON goes to localStorage synchronously (survives an immediate reload); IndexedDB as fallback. */
function save() {
  const json = JSON.stringify({ ...state, screen: state.screen === "recognizing" ? state.recognitionOrigin ?? "photo-guide" : state.screen });
  try {
    localStorage.setItem(LS_KEY, json);
  } catch {
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* ignore */
    }
    void kvSet("state", JSON.parse(json)).catch(() => { /* Still usable in this tab when device storage is full. */ });
  }
}

export function getState() {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>), motion: RouteMotion = "forward", anchor?: string) {
  const p = typeof patch === "function" ? patch(state) : patch;
  const navigating = p.screen !== undefined && p.screen !== state.screen;
  if (navigating) rememberScroll(state);
  if (navigating && motion === "back" && traverseBack(p.screen!, anchor)) {
    // Keep non-routing updates (e.g. the chosen build) while popstate restores its screen.
    state = { ...state, ...p, screen: state.screen };
    return;
  }
  state = { ...state, ...p };
  if (navigating) navigation = { motion, anchor };
  notify();
  save();
}

export function useApp(): AppState {
  return useContext(AppSnapshot);
}

export function getPhotoUrl(id?: string) {
  const photos = state.recognition?.photos;
  return photoUrls.get(id ?? photos?.[photos.length - 1]?.id ?? originalPhoto) ?? null;
}

export function getOriginalPhotoUrl(photoId: string) { return originalUrls.get(photoId); }

export function getPendingPhotoUrl() { return pending?.url; }
export function getPendingPhotoSize() { return pending?.size; }
export function getPendingDemoUpload() { return pending?.demoSource === "upload"; }
export function getPendingTaskId() { return pending?.taskId; }

// Gateway recognition can take minutes. The photo and its task id survive a reload or a killed tab,
// so the scan screen continues the same task instead of uploading again.
const PENDING_PHOTO = "pending-photo";
const PENDING_META = "pending-meta";
interface PendingMeta { size: { width: number; height: number }; taskId?: string; savedAt: number }
const RESUME_MS = 30 * 60_000;

function persistPendingMeta() {
  if (!pending || recognitionMode() !== "gateway" || pending.demoSource) return;
  const meta: PendingMeta = { size: pending.size, taskId: pending.taskId, savedAt: Date.now() };
  void kvSet(PENDING_META, meta).catch(() => { /* resume is best effort */ });
}

export function setPendingTaskId(taskId: string | undefined) {
  if (!pending || pending.taskId === taskId) return;
  pending.taskId = taskId;
  persistPendingMeta();
}

function discardPending() {
  if (pending) {
    URL.revokeObjectURL(pending.url);
    void kvDelete([PENDING_PHOTO, PENDING_META]);
  }
  pending = undefined;
}

async function restorePending(): Promise<boolean> {
  if (recognitionMode() !== "gateway" || isMock()) return false;
  const meta = await kvGet<PendingMeta>(PENDING_META);
  const blob = meta && Date.now() - meta.savedAt < RESUME_MS ? await loadPhoto(PENDING_PHOTO) : undefined;
  if (!meta || !blob) {
    if (meta) void kvDelete([PENDING_PHOTO, PENDING_META]);
    return false;
  }
  pending = { blob, size: meta.size, url: URL.createObjectURL(blob), taskId: meta.taskId };
  return true;
}

export function beginRecognition(blob: Blob, size: { width: number; height: number }, original?: Blob, userUpload = true) {
  discardPending();
  pending = { blob, size, original, url: URL.createObjectURL(blob), demoSource: isMock() ? (userUpload ? "upload" : "sample") : undefined };
  if (recognitionMode() === "gateway" && !pending.demoSource) {
    const shot = pending;
    void savePhoto(PENDING_PHOTO, blob).then(() => { if (shot === pending) persistPendingMeta(); }).catch(() => { /* best effort */ });
  }
  const source = state.screen === "photo-guide" ? previousScreen("photo-guide") : state.screen;
  const recognitionOrigin = state.screen === "home" ? "home"
    : state.photoMode === "replace-latest" ? "results"
    : source === "inventory" || source === "build" ? source : "photo-guide";
  setState({ screen: "recognizing", recognitionOrigin });
}

export function cancelRecognition() {
  discardPending();
  setState({ screen: state.recognitionOrigin ?? "photo-guide" }, "back");
}

export async function restore(): Promise<void> {
  let s = await kvGet<AppState>("state");
  try {
    const ls = localStorage.getItem(LS_KEY);
    if (ls) s = JSON.parse(ls) as AppState;
  } catch { /* IndexedDB fallback. */ }
  const ids = s?.recognition?.photos?.map(p => p.id) ?? [originalPhoto];
  await Promise.all(ids.map(async id => {
    const blob = await loadPhoto(blobKey(id));
    if (blob) photoUrls.set(id, URL.createObjectURL(blob));
  }));
  if (s) {
    state = { ...initial, ...s };
    if (state.screen === "done" && state.plan && !state.plan.workId) finishBuild();
  }
  const validScreen = (screen: Screen): Screen => {
    if (screen === "recognizing" && !pending) return state.recognitionOrigin ?? "photo-guide";
    if ((screen === "build" || screen === "done") && !state.plan) return "home";
    if (screen === "detail" && !state.selected) return state.recognition ? "plans" : "home";
    return screen;
  };
  function applyEntry({ assembly, ...entry }: HistoryRoute) {
    const saved = historyAssembly(assembly);
    if (entry.screen === "detail" && saved.selected) {
      const resuming = state.screen === "build" || (state.screen === "detail" && state.selected && "detFor" in state.selected);
      const live = state.plan;
      state = { ...state, selected: resuming && live?.key === saved.selected.key && !live.workId ? live : saved.selected };
    }
    if ((entry.screen === "build" || entry.screen === "done") && saved.plan) {
      const active = state.plan;
      const sameWork = active?.key === saved.plan.key && (!saved.plan.workId || active.workId === saved.plan.workId);
      const plan = sameWork ? active! : saved.plan;
      state = { ...state, plan, selected: plan };
    }
    state = { ...state, ...entry, screen: validScreen(entry.screen) };
    canonicalScreen(state.screen);
  }
  const entry = startBrowserHistory(state, validScreen, (entry, motion, anchor) => {
    if (state.screen === "recognizing" && entry.screen !== "recognizing") discardPending();
    applyEntry(entry);
    navigation = { motion, anchor };
    notify();
    save();
  });
  applyEntry(entry);
  navigation = { motion: "initial" };
  notify();
  if (state.screen !== "recognizing" && await restorePending()) {
    const recognitionOrigin = state.screen === "home" ? "home" : state.recognitionOrigin ?? "photo-guide";
    setState({ screen: "recognizing", recognitionOrigin });
  }
}

export async function resetAll() {
  await kvClear();
  clearHistoryAssembly();
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
  discardPending();
  photoUrls.forEach(url => URL.revokeObjectURL(url));
  photoUrls.clear();
  originalUrls.forEach(url => URL.revokeObjectURL(url));
  originalUrls.clear();
  state = initial;
  navigation = { motion: "back" };
  notify();
}

// ---- inventory derivation -------------------------------------------------------------------

export interface EffDet {
  det: Detection;
  part: string;
  colour: number;
  /** User rejected the displayed shapes. Still outside inventory until manually identified. */
  noCandidate: boolean;
  /** still needs a decision from the user */
  uncertain: boolean;
  deleted: boolean;
  consumed: boolean;
  edited: boolean;
}

/** An explicit shape choice also covers older edits that predate the confirmed flag. */
export function needsShapeReview(det: Detection, edit?: DetectionEdit): boolean {
  return (det.uncertain || det.background_risk === true) && edit?.confirmed !== true && edit?.part === undefined;
}

export function effectiveDetections(s: AppState): EffDet[] {
  const used = new Set(s.consumedDetections);
  return (s.recognition?.detections ?? []).map((det) => {
    const e = s.edits[det.id] ?? {};
    const noCandidate = e.noCandidate === true && e.part === undefined;
    const edited = noCandidate || e.part !== undefined || e.colour !== undefined;
    return {
      det,
      part: e.part ?? (noCandidate ? "other" : det.part),
      noCandidate,
      colour: e.colour ?? det.colour,
      // a colour pick alone does not settle an uncertain brick; a shape pick (or confirm) does
      uncertain: needsShapeReview(det, e),
      deleted: !!e.deleted,
      consumed: used.has(det.id),
      edited,
    };
  });
}

export function unreviewedDetections(s: AppState): EffDet[] {
  return effectiveDetections(s).filter(d => d.uncertain && !d.noCandidate && !d.consumed && !d.deleted);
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
  return [...m.values()].filter((x) => x.count > 0 && x.part !== "other");
}

export function inventoryCount(s: AppState) {
  return inventory(s).reduce((t, x) => t + x.count, 0);
}

/** Unidentified or rejected shapes stay in the separate unknown tab until a shape is chosen. */
export function inventoryCounts(s: AppState) {
  return {
    available: inventoryCount(s),
    pending: unreviewedDetections(s).filter(d => d.part !== "other").length,
  };
}

/**
 * Assign physical detections to placements (photo-find). Each detection at most once,
 * preferring high confidence and distance from the image edge.
 */
export function assignDetections(s: AppState, model: Model, match: MatchResult): (string | null)[][] {
  const frames = new Map(s.recognition?.photos?.map(p => [p.id, p]));
  const quality = (d: Detection) => {
    const img = frames.get(d.photoId ?? originalPhoto) ?? s.recognition?.image ?? { width: 1, height: 1 };
    const minDim = Math.min(img.width, img.height);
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

/** Local IDs also work on a phone using a plain HTTP Wi-Fi address. */
function localId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function finishBuild() {
  const p = state.plan;
  if (!p) return;
  if (p.workId) { setState({ screen: "done" }); return; }
  const work: SavedWork = { id: localId(), completedAt: Date.now(), key: p.key, model: p.model, match: p.match, name: p.name, label: p.label };
  setState({ screen: "done", works: [work, ...state.works], plan: { ...p, workId: work.id } });
}

/** A replacement is visible only after its image and recognition both succeeded. */
export async function completeRecognition(rec: Recognition) {
  const shot = pending;
  if (!shot) return;
  const id = localId();
  // Only retakes need to re-match the unfinished placements.
  const [matcher] = await Promise.all([
    state.photoMode === "retake" && state.plan ? import("./recommend") : undefined,
    savePhoto(blobKey(id), shot.blob),
  ]);
  if (shot !== pending) { await kvDelete([blobKey(id)]); return; }
  const previous = state.recognition;
  const append = state.photoMode === "append";
  const replaceLatest = state.photoMode === "replace-latest";
  const retake = state.photoMode === "retake" && state.plan;
  const priorPhotos = previous?.photos?.length ? previous.photos : previous ? [{ id: originalPhoto, ...previous.image }] : [];
  const keepCount = append ? priorPhotos.length : replaceLatest ? Math.max(0, priorPhotos.length - 1) : 0;
  const keptPhotos = priorPhotos.slice(0, keepCount);
  const removedPhotos = priorPhotos.slice(keepCount);
  const oldDetections = previous?.detections ?? [];
  const keptDetections = append ? oldDetections : replaceLatest
    ? oldDetections.filter(d => (d.photoId ?? originalPhoto) !== removedPhotos[0]?.id) : [];
  const recognition: Recognition = {
    ...rec,
    photos: [...keptPhotos, { id, ...rec.image, demoSource: shot.demoSource }],
    detections: [
      ...keptDetections,
      ...rec.detections.map(d => ({ ...d, id: id + ":" + d.id, photoId: id })),
    ],
  };
  const change: Partial<AppState> = { recognition, photoSize: shot.size, photoMode: "new", screen: append ? "inventory" : "results" };
  if (replaceLatest) {
    const kept = new Set(keptDetections.map(d => d.id));
    change.edits = Object.fromEntries(Object.entries(state.edits).filter(([id]) => kept.has(id)));
    change.consumedDetections = state.consumedDetections.filter(id => kept.has(id));
    change.selected = undefined;
    change.plan = undefined;
  } else if (!append) Object.assign(change, { added: [], edits: {}, consumedAdded: [], consumedDetections: [], selected: undefined, plan: undefined });
  if (retake && matcher) {
    const step = retake.step;
    const source = retake.model;
    const remaining = {
      ...source, steps: source.steps.slice(step),
      colourPolicy: source.colourPolicy && {
        ...source.colourPolicy, placementRegions: source.colourPolicy.placementRegions.slice(step),
      },
    };
    const fresh = { ...state, ...change };
    const m = matcher.matchInventory(remaining, inventory(fresh));
    const match = { ...m, pieces: retake.match.pieces, assignment: [...retake.match.assignment.slice(0, step), ...m.assignment], assigned: [...retake.match.assigned.slice(0, step), ...m.assigned] };
    const detFor = [...retake.model.steps.slice(0, step).map(row => row.map(() => null)), ...assignDetections(fresh, remaining, m)];
    Object.assign(change, { screen: "build", selected: { key: retake.key, name: retake.name, label: retake.label, model: retake.model, match }, plan: { ...retake, stockStartStep: step, detFor, match } });
  }
  photoUrls.set(id, shot.url);
  if (shot.original) originalUrls.set(id, URL.createObjectURL(shot.original));
  pending = undefined;
  void kvDelete([PENDING_PHOTO, PENDING_META]);
  setState(change);
  if (removedPhotos.length) {
    for (const { id } of removedPhotos) {
      const url = photoUrls.get(id);
      if (url) URL.revokeObjectURL(url);
      photoUrls.delete(id);
      const original = originalUrls.get(id);
      if (original) URL.revokeObjectURL(original);
      originalUrls.delete(id);
    }
    await kvDelete(removedPhotos.map(p => blobKey(p.id)));
  }
}
