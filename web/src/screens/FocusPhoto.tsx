import { useEffect, useRef, useState } from "react";
import type { Detection, Recognition } from "../types";
import { cropAround, Photo } from "../ui";
import "./focus-photo.css";

type ViewBox = [number, number, number, number];
export type PhotoSource = { url: string; width: number; height: number };
type Point = { x: number; y: number };

function gesture(points: Map<number, Point>) {
  const [a, b = a] = points.values();
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
}

// A view larger than the source is letterboxed, keeping even a small or panoramic photo sharp.
function origin(offset: number, span: number, frameSpan: number) {
  return span >= frameSpan ? (frameSpan - span) / 2 : Math.max(0, Math.min(frameSpan - span, offset));
}

export function editCrop(bbox: Detection["bbox"], width: number, aspect = 1): ViewBox {
  const [x, y, w, h] = bbox;
  const height = width / aspect;
  // At the edge of a photo, show the margin instead of pushing the outlined piece to one side.
  return [x + (w - width) / 2, y + (h - height) / 2, width, height];
}

export function FocusPhoto({ rec, active, editSource, onImageError }: {
  rec: Recognition; active: string; editSource?: PhotoSource; onImageError?: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const touchRect = useRef<DOMRect | null>(null);
  const points = useRef(new Map<number, Point>());
  const anim = useRef(0);
  const detection = rec.detections.find(d => d.id === active)!;
  const frame = rec.photos?.find(p => p.id === (detection.photoId ?? "original")) ?? rec.image;
  const cssPixelsPerUnit = editSource && 2 * editSource.width / (frame.width * (window.devicePixelRatio || 1));
  const [camera, setCamera] = useState<ViewBox>(() => cropAround(rec, [active], 2.55, 1, Math.min(112, frame.width * .13)));
  const current = useRef(camera);
  const [x, y, w, h] = detection.bbox;
  const mapLeft = x + w / 2 > camera[0] + camera[2] * .56 && y + h / 2 > camera[1] + camera[3] * .65;
  const apply = (box: ViewBox) => {
    current.current = box;
    svg.current?.setAttribute("viewBox", box.join(" "));
  };
  useEffect(() => {
    const element = stage.current!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fit = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = width / height;
      const end = cssPixelsPerUnit
        ? editCrop(detection.bbox, Math.max(2.4 * Math.max(w, h * ratio), width / cssPixelsPerUnit), ratio)
        : cropAround(rec, [active], 2.55, ratio, Math.min(112, frame.width * .13));
      const start = cropAround(rec, [active], 4, ratio, Math.min(440, frame.width * .52));
      cancelAnimationFrame(anim.current);
      if (motion.matches || editSource) {
        apply(end);
        setCamera(end);
        return;
      }
      apply(start);
      const from = performance.now();
      const animate = (now: number) => {
        const t = motion.matches ? 1 : Math.min(1, Math.max(0, (now - from) / 380));
        apply(end.map((v, i) => v + (start[i] - v) * (1 - t) ** 3) as ViewBox);
        if (t < 1) anim.current = requestAnimationFrame(animate);
        else setCamera(current.current);
      };
      anim.current = requestAnimationFrame(animate);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(anim.current); };
  }, [frame, rec, active, detection, w, h, cssPixelsPerUnit, editSource]);

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    cancelAnimationFrame(anim.current);
    touchRect.current = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = current.current;
    const touches = points.current;
    const rect = touchRect.current;
    if (!rect || !touches.has(e.pointerId)) return;
    const old = gesture(touches);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const next = gesture(touches);
    const ratio = rect.width / rect.height;
    const min = cssPixelsPerUnit ? rect.width / cssPixelsPerUnit : 64;
    const max = cssPixelsPerUnit ? Math.max(frame.width, frame.height * ratio, min) : Math.min(frame.width, frame.height * ratio);
    const delta = old.distance && next.distance ? old.distance / next.distance : 1;
    const width = Math.min(max, Math.max(Math.min(max, min), box[2] * delta));
    const height = width / ratio;
    const x = box[0] + (old.x - rect.left) * box[2] / rect.width - (next.x - rect.left) * width / rect.width;
    const y = box[1] + (old.y - rect.top) * box[3] / rect.height - (next.y - rect.top) * height / rect.height;
    // The edit preview can start with letterboxing when a piece touches the image edge.
    // Let the same point stay under the fingers, keeping the camera centre on the photo.
    const left = editSource ? Math.max(-width / 2, Math.min(x, frame.width - width / 2)) : origin(x, width, frame.width);
    const top = editSource ? Math.max(-height / 2, Math.min(y, frame.height - height / 2)) : origin(y, height, frame.height);
    apply([left, top, width, height]);
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    if (points.current.delete(e.pointerId) && points.current.size === 0) {
      touchRect.current = null;
      setCamera(current.current);
    }
  };
  return <div className="kit-find-stage" data-detection={active} ref={stage} onPointerDown={down} onPointerMove={move}
    onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
    <Photo rec={rec} svgRef={svg} ids={[active]} imageUrl={editSource?.url} onImageError={onImageError}
      highlight={editSource ? new Set([active]) : undefined} circle={editSource ? undefined : [active]}
      spotlight={active} crop={camera} className="kit-find-closeup" testId={editSource ? "edit-zoom" : "find-zoom"} />
    <Photo rec={rec} ids={[active]} circle={[active]} imageUrl={editSource?.url} className={`kit-find-overview ${mapLeft ? "map-left" : ""}`} />
  </div>;
}
