import { describe } from "../catalog";
import type { InventoryItem } from "../types";
import { StatusBadge } from "./Bricks";

export function AlternateColour({ fixedMissing, badgeClass }: { fixedMissing: InventoryItem[]; badgeClass?: string }) {
  const rows = [...fixedMissing].sort((a, b) => a.part.localeCompare(b.part) || a.colour - b.colour);
  return <>
    <StatusBadge tone="alternate" className={badgeClass}>换个颜色也能拼</StatusBadge>
    <small className="fixed-colour-note" data-testid="fixed-colour-note">
      想和图上一样：再找 {rows.map(p => `${describe(p.part, p.colour)} ×${p.count}`).join("、")}
    </small>
  </>;
}
