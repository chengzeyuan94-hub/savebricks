import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from "react";
import { Icon } from "./UI";
import studs from "../assets/deco/stud-strip.svg?no-inline";
import cells from "../assets/deco/progress-cells.svg?no-inline";
import "./bricks.css";

type CardProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  as?: "section" | "article" | "div" | "button";
};

/** The same top-edge LEGO-like studs are used on panels and selectable cards. */
export function BrickCard({ as = "section", className = "", children, ...props }: CardProps) {
  const contents = <>
    <svg className="brick-card-studs" viewBox="0 0 118 18" aria-hidden="true">
      {[0, 46, 92].map(x => <use key={x} href={studs + "#stud"} x={x} width="26" height="18" />)}
    </svg>
    {children}
  </>;
  const classes = "brick-card " + className;
  if (as === "button") return <button type="button" {...props} className={classes}>{contents}</button>;
  const Tag = as;
  return <Tag {...props as HTMLAttributes<HTMLElement>} className={classes}>{contents}</Tag>;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "next" | "secondary" | "danger" | "yellow";
};
export function BrickButton({ variant = "primary", className = "", children, ...props }: ButtonProps) {
  return <button type="button" {...props} className={`brick-button brick-button-${variant} ${className}`}>{children}</button>;
}

const statusIcons = { ready: "check", confirm: "search", missing: "parts-stack", alternate: "palette", unknown: "question" } as const;
export function StatusBadge({ tone, children, className = "", ...props }: HTMLAttributes<HTMLSpanElement> & {
  tone: keyof typeof statusIcons; children: ReactNode;
}) {
  return <span {...props} className={`brick-badge brick-badge-${tone} ${className}`}><Icon name={statusIcons[tone]} size={20} />{children}</span>;
}

export function BrickProgress({ value, max, className = "", ...props }: HTMLAttributes<HTMLDivElement> & {
  value?: number; max: number;
}) {
  const count = Math.max(1, Math.min(max, 12));
  const filled = value === undefined ? 0 : Math.ceil(count * value / Math.max(max, 1));
  return <div role="progressbar" aria-label={value === undefined ? "正在识别" : "搭建进度"} aria-valuemin={0}
    aria-valuemax={max} aria-valuenow={value} {...props} className={`brick-progress ${className}`} data-working={value === undefined || undefined}>
    {Array.from({ length: count }, (_, i) => <svg key={i} data-current={i === filled - 1 || undefined} className={i < filled ? "filled" : undefined} viewBox="0 0 30 32"
      aria-hidden="true" style={{ "--cell-delay": i * 140 + "ms" } as CSSProperties}><use href={cells + "#progress-cell"} width="30" height="32" /></svg>)}
  </div>;
}
