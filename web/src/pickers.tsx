import { useState } from "react";
import { catalog, colourHex, colourName, KIND_ZH } from "./catalog";
import { PartThumb } from "./three/Thumb";

export function ColourPicker({ value, onPick }: { value?: number; onPick: (c: number) => void }) {
  const cols = catalog().colours;
  return (
    <div className="swatches" data-testid="colour-picker">
      {cols.map((c) => (
        <button key={c.code} aria-pressed={value === c.code} className={`swatch ${value === c.code ? "on" : ""}`} onClick={() => onPick(c.code)} data-testid={`colour-${c.code}`}>
          <i style={{ background: colourHex(c.code) }} />
          <span>{colourName(c.code)}</span>
        </button>
      ))}
    </div>
  );
}

export function PartPicker({ value, colour, onPick }: { value?: string; colour: number; onPick: (p: string) => void }) {
  const parts = catalog().parts;
  const kinds = Object.keys(KIND_ZH).filter((k) => parts.some((p) => p.kind === k));
  const start = parts.find((p) => p.id === value)?.kind ?? kinds[0];
  const [kind, setKind] = useState(start);
  const list = parts.filter((p) => p.kind === kind).sort((a, b) => a.w * a.d - b.w * b.d || a.h - b.h);
  return (
    <div className="part-picker" data-testid="part-picker">
      <div className="tabs">
        {kinds.map((k) => (
          <button key={k} aria-pressed={kind === k} className={`tab ${k === kind ? "on" : ""}`} onClick={() => setKind(k)}>
            {KIND_ZH[k]}
          </button>
        ))}
      </div>
      <div className="part-grid">
        {list.map((p) => (
          <button key={p.id} aria-pressed={value === p.id} className={`part-cell ${p.id === value ? "on" : ""}`} onClick={() => onPick(p.id)} data-testid={`pick-${p.id}`}>
            <PartThumb part={p.id} colour={colour} size={64} />
            <span>{p.name_zh}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
