import { lazy, Suspense } from "react";
import type { ViewerProps } from "./Viewer3D";

const loadViewer = () => import("./Viewer3D");
const Canvas = lazy(() => loadViewer().then(module => ({ default: module.Viewer3D })));

/** Start the same module import used by Detail after the recommendation cards have painted. */
export function warmViewerOnIdle() {
  let idle: number | undefined;
  let timer: number;
  const load = () => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", schedule);
    // A speculative failure must not replace React.lazy's own loading attempt.
    void loadViewer().catch(() => {});
  };
  function schedule() {
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (!document.hidden) {
      timer = window.setTimeout(() => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(load, { timeout: 1500 });
        else load();
      }, 250);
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
