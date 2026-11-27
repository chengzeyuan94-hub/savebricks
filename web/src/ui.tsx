// Small shared UI pieces.
import { useEffect, useRef, type ReactNode } from "react";
import { colourHex, colourName, partName } from "./catalog";
import { getPhotoUrl } from "./state";
import { PartThumb } from "./three/Thumb";
import type { Recognition } from "./types";

export function TopBar({ title, onBack, right }: { title?: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-btn" onClick={onBack} aria-label="返回" data-testid="back">
          ‹
        </button>
      ) : (
        <span className="logo-small">拼啥</span>
      )}
      <h1 className="topbar-title">{title}</h1>
      <span className="topbar-right">{right}</span>
    </header>
  );
}

export function Footer() {
  return <footer className="footer">本工具与乐高集团无关联，不受其认可或赞助</footer>;
}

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
  ids?: string[]; // detections drawn
  highlight?: Set<string>;
  circle?: string[]; // detections circled (photo-find)
  dim?: Set<string>; // drawn faded (deleted / other)
  crop?: [number, number, number, number]; // viewBox crop in image px
  onTap?: (id: string) => void;
  className?: string;
  testId?: string;
}

/** Photo with detection outlines as one SVG (scales and crops uniformly). */
export function Photo({ rec, ids, highlight, circle, dim, crop, onTap, className, testId, lightUp }: PhotoProps & { lightUp?: boolean }) {
  const url = getPhotoUrl();
  const { width, height } = rec.image;
  const vb = crop ?? [0, 0, width, height];
  const show = ids ? new Set(ids) : null;
  // thin outlines: ~1 px on a phone-width photo even with hundreds of bricks
  const sw = Math.max(vb[2], vb[3]) / (crop ? 70 : 320);
  return (
    <svg className={`photo ${crop ? "is-crop" : ""} ${className ?? ""}`} viewBox={vb.join(" ")} preserveAspectRatio="xMidYMid meet" data-testid={testId}>
      {url && <image href={url} x={0} y={0} width={width} height={height} />}
      {!url && <rect width={width} height={height} fill="#ddd" />}
      {rec.detections.map((d, i) => {
        if (show && !show.has(d.id)) return null;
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
        if (!d) return null;
        const [x, y, w, h] = d.bbox;
        const r = Math.max(w, h) * 0.75 + sw * 6;
        return (
          <g key={"c" + id}>
            <circle cx={x + w / 2} cy={y + h / 2} r={r} className="find-ring" strokeWidth={sw * 3} />
            <circle cx={x + w / 2} cy={y + h / 2} r={r} className="find-ring2" strokeWidth={sw * 3} />
          </g>
        );
      })}
    </svg>
  );
}

function bboxPoly([x, y, w, h]: number[]): [number, number][] {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

/** Crop rectangle around detections with padding, keeping a pleasant aspect. */
export function cropAround(rec: Recognition, ids: string[], pad = 1.6, aspect = 1, margin = 40): [number, number, number, number] {
  const ds = rec.detections.filter((d) => ids.includes(d.id));
  if (!ds.length) return [0, 0, rec.image.width, rec.image.height];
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
  w = Math.min(w, rec.image.width);
  h = Math.min(h, rec.image.height);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const x = Math.max(0, Math.min(rec.image.width - w, cx - w / 2));
  const y = Math.max(0, Math.min(rec.image.height - h, cy - h / 2));
  return [x, y, w, h];
}

export function Sheet({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" ref={ref} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title} data-testid={testId}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="关闭" data-testid="sheet-close">
            ×
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
