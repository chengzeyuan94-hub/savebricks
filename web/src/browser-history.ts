// Browser entries contain navigation context. Live inventory, edits and photos stay in the app store.
import type { AppState, Navigation, RouteMotion, Screen } from "./state";
import type { TargetChoice } from "./types";

const screens: Screen[] = ["home", "target", "photo-guide", "recognizing", "results", "plans", "inventory", "works", "settings", "detail", "build", "done"];
export type HistoryRoute = Pick<AppState, "screen" | "target" | "reuseInventory" | "photoMode" | "privacyReturn" | "detailReturn"> & { assembly?: string };
type TargetView = { category: TargetChoice["category"]; filter: string };
interface Entry {
  savebrick: 1;
  trail: Screen[];
  route: HistoryRoute;
  scroll: number;
  targetView?: TargetView;
  base?: boolean;
  dialog?: boolean;
  dialogDepth?: number;
}
let current: Entry | undefined;
const dialogs: (() => void)[] = [];
const depth = (entry?: Entry) => entry?.dialog ? entry.dialogDepth ?? 1 : 0;
let closingMarker = false;
let deferredCommit: (() => void) | undefined;
let programBack: { anchor?: string } | undefined;

type AssemblySnapshot = Pick<AppState, "selected" | "plan">;
const assemblyPrefix = "pinsha-history-assembly:";
const assemblyMemory = new Map<string, AssemblySnapshot>();
function saveAssembly(s: AppState, existing?: string) {
  if (!["detail", "build", "done"].includes(s.screen)) return;
  const key = existing ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  const snapshot = { selected: s.selected, plan: s.plan };
  assemblyMemory.set(key, snapshot);
  try { sessionStorage.setItem(assemblyPrefix + key, JSON.stringify(snapshot)); } catch { /* memory works in this tab */ }
  return key;
}

export function historyAssembly(key: string | undefined): AssemblySnapshot {
  if (!key) return {};
  const cached = assemblyMemory.get(key);
  if (cached) return cached;
  try { return JSON.parse(sessionStorage.getItem(assemblyPrefix + key) ?? "{}"); } catch { return {}; }
}

export function clearHistoryAssembly() {
  assemblyMemory.clear();
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(assemblyPrefix)) sessionStorage.removeItem(key);
  } catch { /* Storage may be unavailable in an embedded browser. */ }
}

function route(s: AppState): HistoryRoute {
  const { screen, target, reuseInventory, photoMode, privacyReturn, detailReturn } = s;
  return { screen, target, reuseInventory, photoMode, privacyReturn, detailReturn };
}
function url(screen: Screen) {
  const u = new URL(location.href);
  u.hash = screen === "home" ? "" : screen;
  return u;
}
function write(entry: Entry, push = false) {
  if (push) history.pushState(entry, "", url(entry.route.screen));
  else history.replaceState(entry, "", url(entry.route.screen));
  current = entry;
}
function isEntry(value: unknown): value is Entry {
  const e = value as Entry | null;
  return e?.savebrick === 1 && Array.isArray(e.trail) && screens.includes(e.route?.screen);
}

// A root slot shared by the three Tabs sits above Home. Replacing that slot never creates
// tab-to-tab history. Back from a root tab can therefore return Home even on iOS.
export function startBrowserHistory(state: AppState, validScreen: (screen: Screen) => Screen,
  restore: (route: HistoryRoute, motion: RouteMotion, anchor?: string) => void): HistoryRoute {
  const existing = history.state;
  const hash = location.hash.slice(1) as Screen;
  const deep = screens.includes(hash) ? hash : undefined;
  const initial = { ...route(state), screen: deep ?? state.screen };
  const home: Entry = { savebrick: 1, trail: [], route: { screen: "home" }, scroll: 0, base: true };
  history.scrollRestoration = "manual";
  if (isEntry(existing) && !existing.base && existing.route.screen === initial.screen) {
    current = existing;
    if (existing.dialog) { closingMarker = true; history.go(-depth(existing)); }
    // The Blob for an in-flight scan lives only in this document. A refresh returns to
    // the existing capture origin rather than leaving two identical routes on Back.
    else if (existing.route.screen === "recognizing" && state.screen !== "recognizing") {
      const origin = state.recognitionOrigin ?? "photo-guide";
      const i = existing.trail.lastIndexOf(origin);
      if (i >= 0) { closingMarker = true; history.go(i - existing.trail.length); }
    }
  } else {
    initial.screen = validScreen(initial.screen);
    // Reuse a restored root entry if a previous app version only saved a screen in local storage.
    if (!isEntry(existing)) {
      write(home);
      write({ ...home, base: false }, true);
    } else current = existing;
    if (current?.route.screen !== initial.screen || current.base) {
      write({ savebrick: 1, trail: initial.screen === "home" ? [] : ["home"], route: { ...initial, assembly: saveAssembly(state) }, scroll: 0 }, true);
    }
  }
  window.addEventListener("pagehide", () => rememberScroll());
  window.addEventListener("popstate", event => {
    const next = event.state;
    if (!isEntry(next)) return;
    const previous = current;
    current = next;
    if (closingMarker) {
      closingMarker = false;
      const apply = deferredCommit;
      deferredCommit = undefined;
      apply?.();
      return;
    }
    if (previous?.dialog && depth(next) < depth(previous) && dialogs.length &&
        previous.trail.length === next.trail.length && previous.route.screen === next.route.screen) {
      dialogs.slice(depth(next), depth(previous)).reverse().forEach(close => close());
      return;
    }
    // A discarded transient dialog cannot be reopened by the browser's forward button.
    if (next.dialog) { history.back(); return; }
    if (next.base) {
      if (previous?.route.screen === "home" && !previous.trail.length) {
        history.back();
        return;
      }
      write({ ...home, base: false }, true);
    }
    const back = next.base || next.trail.length <= (previous?.trail.length ?? 0);
    const anchor = programBack?.anchor;
    programBack = undefined;
    restore(current!.route, back ? "back" : "forward", anchor);
  });
  if (current?.route.screen === "recognizing" && closingMarker) {
    return { ...current.route, screen: state.recognitionOrigin ?? "photo-guide" };
  }
  return current!.route;
}

export function rememberScroll(s?: AppState) {
  if (current && !current.dialog && document.body.dataset.screen === current.route.screen) {
    if (s && s.screen === current.route.screen && current.route.assembly) saveAssembly(s, current.route.assembly);
    write({ ...current, scroll: window.scrollY });
  }
}
export function canonicalScreen(screen: Screen) {
  if (!closingMarker && current && current.route.screen !== screen) write({ ...current, route: { ...current.route, screen }, dialog: false });
}
export function targetView() { return current?.route.screen === "target" ? current.targetView : undefined; }
export function rememberTarget(targetView: TargetView) {
  if (current?.route.screen === "target" && !current.dialog) write({ ...current, targetView });
}
export function restoredScroll(screen: Screen) { return current?.route.screen === screen ? current.scroll : 0; }
export function previousScreen(screen: Screen) {
  return current?.route.screen === screen ? current.trail.at(-1) : undefined;
}

// In-app Back uses the native stack as well, including jumps from a retake through PhotoGuide.
export function traverseBack(screen: Screen, anchor?: string) {
  if (!current || closingMarker || current.dialog) return false;
  const i = current.trail.lastIndexOf(screen);
  if (i < 0) return false;
  if (!programBack) {
    programBack = { anchor };
    history.go(i - current.trail.length);
  }
  return true;
}

// Record the screen React actually presented. A superseded lazy import never adds a dead entry.
export function commitBrowserRoute(state: AppState, nav: Navigation) {
  if (!current) return;
  if (closingMarker) { deferredCommit = () => commitBrowserRoute(state, nav); return; }
  if (current.route.screen === state.screen) return;
  // The OS can leave us on the root guard when this tab has no external predecessor.
  if (current.base) write({ ...current, base: false }, true);
  if (state.screen === "results" && current.route.screen === "recognizing" &&
      state.recognitionOrigin === "results" && traverseBack("results")) return;
  if (nav.motion === "tab" && state.screen === "home" && current.trail.includes("home")) {
    write({ ...current, route: route(state), scroll: 0 });
    traverseBack("home");
    return;
  }
  const retaking = state.screen === "recognizing" && current.route.screen === "photo-guide" &&
    (state.recognitionOrigin === "build" || state.recognitionOrigin === "inventory" || state.recognitionOrigin === "results");
  const replacing = retaking || nav.motion === "tab" || nav.motion === "back" || current.route.screen === "recognizing";
  const trail = replacing ? current.trail : [...current.trail, current.route.screen];
  write({ savebrick: 1, route: { ...route(state), assembly: saveAssembly(state) }, trail, scroll: 0 }, !replacing);
}

export function registerDialog(close: () => void) {
  rememberScroll();
  dialogs.push(close);
  const level = dialogs.length;
  if (current) write({ ...current, dialog: true, dialogDepth: level }, true);
  function retire() {
    if (depth(current) !== level || closingMarker) return;
    closingMarker = true;
    history.back();
  }
  return {
    retire,
    unregister() {
      retire();
      const i = dialogs.indexOf(close);
      if (i >= 0) dialogs.splice(i, 1);
    },
  };
}
