import { lazy, Suspense } from "react";
import type { ViewerProps } from "./Viewer3D";

const loadViewer = () => import("./Viewer3D");
const Canvas = lazy(() => loadViewer().then(module => ({ default: module.Viewer3D })));

/** Warm the drawing route and its renderer after the recommendation cards have painted. */
export function warmViewerOnIdle() {
  let idle: number | undefined;
  let timer: number;
  const load = () => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", schedule);
    // Deep links to recommendations can skip the Home route preloads. Keep the drawing's
    // shared photo and style dependencies off the tap-to-first-frame path as well.
    void loadViewer().catch(() => {});
    void import("../screens/Assembly").catch(() => {});
  };
  function schedule() {
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (!document.hidden) {
      timer = window.setTimeout(() => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(load, { timeout: 1500 });
        else load();
      }, 50); // Leave the first card paint free, then use the next idle period.
    }
  }
  document.addEventListener("visibilitychange", schedule);
  schedule();
  return () => {
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    document.removeEventListener("visibilitychange", schedule);
  };
}

// Preparing the assembly screens on Home must not load Three or allocate a WebGL context.
export function Viewer3D(props: ViewerProps) {
  return <Suspense fallback={<div className="viewer" aria-busy="true" aria-label="正在打开积木模型" />}>
    <Canvas {...props} />
  </Suspense>;
}
