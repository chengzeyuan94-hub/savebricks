// Small shared UI pieces.
import { useId, useRef, useState } from "react";
import { colourHex, colourName, partName } from "./catalog";
import { getPhotoUrl } from "./state";
import { PartThumb } from "./three/Thumb";
import type { Recognition } from "./types";

export { Footer, TopBar } from "./design/PageChrome";

export function Stars({ n }: { n: number }) {
  const k = Math.max(1, Math.min(3, Math.round(n || 1)));
  return (
    <span className="stars" aria-label={`难度 ${k} 星`}>
      {"★".repeat(k)}
      <span className="stars-off">{"★".repeat(3 - k)}</span>
    </span>
  );
}

export function PartLabel({ part, colour, count, size = 48 }: { part: string; colour: number; count?: number; size?: number }) {
  return (
    <span className="part-label">
      <PartThumb part={part} colour={colour} size={size} />
      <span className="part-label-text">
        <span className="part-name">{partName(part)}</span>
        <span className="part-colour">
          <i className="dot" style={{ background: colourHex(colour) }} />
          {colourName(colour)}
        </span>
      </span>
      {count !== undefined && <span className="count">×{count}</span>}
    </span>
  );
}

export interface PhotoProps {
  rec: Recognition;
  svgRef?: React.Ref<SVGSVGElement>;
  imageUrl?: string;
  onImageError?: () => void;
  ids?: string[]; // detections drawn
  highlight?: Set<string>;
  spotlight?: string; // maintain original exposure inside this silhouette
  circle?: string[]; // detections circled (photo-find)
  dim?: Set<string>; // drawn faded (deleted / other)
  crop?: [number, number, number, number]; // viewBox crop in image px
  onTap?: (id: string) => void;
  className?: string;
  testId?: string;
}

/** Photo with detection outlines as one SVG (scales and crops uniformly). */
export function Photo({ rec, svgRef, imageUrl, onImageError, ids, highlight, circle, dim, crop, onTap, className, testId, lightUp, spotlight }: PhotoProps & { lightUp?: boolean }) {
  const focus = highlight?.values().next().value ?? circle?.[0] ?? (crop ? ids?.[0] : undefined);
  const [tab, setTab] = useState<{ id: string; focus?: string }>();
  const selected = tab && tab.focus === focus ? tab.id : focus ? rec.detections.find(d => d.id === focus)?.photoId ?? "original" : undefined;
  const photos = rec.photos ?? [];
  const source = photos.find(p => p.id === selected) ?? photos[photos.length - 1];
  const url = imageUrl ?? getPhotoUrl(source?.id);
  const { width, height } = source ?? rec.image;
  const vb = crop ?? [0, 0, width, height];
  const show = ids ? new Set(ids) : null;
  const maskId = useId();
  const target = spotlight ? rec.detections.find(d => d.id === spotlight) : undefined;
  const silhouette = target && (target.polygon.length >= 3 ? target.polygon : bboxPoly(target.bbox));
  // thin outlines: ~1 px on a phone-width photo even with hundreds of bricks
  const sw = Math.max(vb[2], vb[3]) / (crop ? 70 : 320);
  return (
    <>
    {!!onTap && !crop && photos.length > 1 && <div className="photo-tabs" aria-label="零件照片">
      {photos.map((p, i) => <button key={p.id} aria-pressed={source?.id === p.id} onClick={() => setTab({ id: p.id, focus })}>照片 {i + 1}</button>)}
    </div>}
    <svg ref={svgRef} className={`photo ${crop ? "is-crop" : ""} ${className ?? ""}`} viewBox={vb.join(" ")} preserveAspectRatio="xMidYMid meet" data-testid={testId}>
      {url && <image key={url} href={url} onError={onImageError} x={0} y={0} width={width} height={height} />}
      {!url && <rect width={width} height={height} fill="#ddd" />}
      {silhouette && <g pointerEvents="none">
        <defs><mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <rect width={width} height={height} fill="white" />
          <polygon points={silhouette.map(p => p.join(",")).join(" ")} fill="black" />
        </mask></defs>
        <rect width={width} height={height} fill="black" opacity=".6" mask={`url(#${maskId})`} />
      </g>}
      {rec.detections.map((d, i) => {
        if (source && (d.photoId ?? "original") !== source.id) return null;
        if ((spotlight && !highlight?.has(d.id)) || (show && !show.has(d.id))) return null;
        const hl = highlight?.has(d.id);
        const faded = dim?.has(d.id);
        const pts = d.polygon.length >= 3 ? d.polygon : bboxPoly(d.bbox);
        return (
          <polygon
            key={d.id}
            points={pts.map((p) => p.join(",")).join(" ")}
            className={`det ${lightUp ? "light" : ""} ${hl ? "hl" : ""} ${faded ? "faded" : ""} ${d.uncertain ? "unsure" : ""}`}
            strokeWidth={hl ? sw * 2.6 : faded ? sw * 0.7 : sw}
            style={lightUp ? { animationDelay: `${Math.min(i * 4, 900)}ms` } : undefined}
            onClick={onTap ? (e) => (e.stopPropagation(), onTap(d.id)) : undefined}
          />
        );
      })}
      {circle?.map((id) => {
        const d = rec.detections.find((x) => x.id === id);
        if (!d || (source && (d.photoId ?? "original") !== source.id)) return null;
        const [x, y, w, h] = d.bbox;
        if (spotlight) {
          const radius = Math.hypot(w, h) / 2 + vb[2] * .015;
          const cx = x + w / 2, cy = y + h / 2;
          const dx = cx < vb[0] + vb[2] / 2 ? 1 : -1;
          const dy = cy < vb[1] + vb[3] / 2 ? 1 : -1;
          const unit = vb[2] / 330;
          return <g key={id} data-focus-id={id} pointerEvents="none">
            <circle className="kit-ring-halo" cx={cx} cy={cy} r={radius} />
            <circle className="kit-ring-core" cx={cx} cy={cy} r={radius} />
            <g transform={`translate(${cx + dx * radius * .72} ${cy + dy * radius * .72}) scale(${dx * unit} ${dy * unit})`}>
              <path className="kit-focus-arrow" d="M0 0 3 21l6-6 16 16 8-8-16-16 6-6Z" strokeLinejoin="round" />
            </g>
          </g>;
        }
        const r = Math.max(w, h) * 0.75 + sw * 6;
        return (
          <g key={"c" + id}>
            <circle cx={x + w / 2} cy={y + h / 2} r={r} className="find-ring" strokeWidth={sw * 3} />
            <circle cx={x + w / 2} cy={y + h / 2} r={r} className="find-ring2" strokeWidth={sw * 3} />
          </g>
        );
      })}
    </svg>
    </>
  );
}

function bboxPoly([x, y, w, h]: number[]): [number, number][] {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

/** Crop rectangle around detections with padding, keeping a pleasant aspect. */
export function cropAround(rec: Recognition, ids: string[], pad = 1.6, aspect = 1, margin = 40, minWidth = 0): [number, number, number, number] {
  const first = rec.detections.find(d => d.id === ids[0]);
  const frame = rec.photos?.find(p => p.id === (first?.photoId ?? "original")) ?? rec.image;
  const ds = rec.detections.filter(d => ids.includes(d.id) && d.photoId === first?.photoId);
  if (!ds.length) return [0, 0, frame.width, frame.height];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of ds) {
    x0 = Math.min(x0, d.bbox[0]);
    y0 = Math.min(y0, d.bbox[1]);
    x1 = Math.max(x1, d.bbox[0] + d.bbox[2]);
    y1 = Math.max(y1, d.bbox[1] + d.bbox[3]);
  }
  let w = (x1 - x0) * pad + margin, h = (y1 - y0) * pad + margin;
  if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  w = Math.min(Math.max(w, minWidth), frame.width, frame.height * aspect);
  h = w / aspect;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const x = Math.max(0, Math.min(frame.width - w, cx - w / 2));
  const y = Math.max(0, Math.min(frame.height - h, cy - h / 2));
  return [x, y, w, h];
}

export { Sheet } from "./Sheet";
