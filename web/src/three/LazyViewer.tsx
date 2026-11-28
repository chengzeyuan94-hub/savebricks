import { lazy, Suspense } from "react";
import type { ViewerProps } from "./Viewer3D";

const Canvas = lazy(() => import("./Viewer3D").then(module => ({ default: module.Viewer3D })));

// Preparing the assembly screens on Home must not load Three or allocate a WebGL context.
export function Viewer3D(props: ViewerProps) {
  return <Suspense fallback={<div className="viewer" aria-busy="true" aria-label="正在打开积木模型" />}>
    <Canvas {...props} />
  </Suspense>;
}
