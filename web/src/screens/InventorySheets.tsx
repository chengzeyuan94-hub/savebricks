import { useState } from "react";
import { BrickButton } from "../design/Bricks";
import { Icon } from "../design/UI";
import { describe } from "../catalog";
import { ColourPicker, PartPicker } from "../pickers";
import { effectiveDetections, getState, inventory, setState, usableDetections, useApp, type AppState } from "../state";
import type { UndoDeletion } from "./UndoToast";
import type { DetectionEdit } from "../types";
import { Photo, cropAround, PartLabel, Sheet } from "../ui";

export interface Group {
  key: string;
  part: string;
  colour: number;
  ids: string[];
  added: number;
}

export interface EditTarget { ids: string[]; addedKey?: string }

export function editDets(s: AppState, ids: string[], e: DetectionEdit) {
  const edits = { ...s.edits };
  for (const id of ids) edits[id] = { ...edits[id], ...e };
  return { edits };
}

export function groupsFor(s: AppState): Group[] {
  const ids = new Map<string, string[]>();
  for (const d of usableDetections(s)) {
    const key = d.part + "|" + d.colour;
    const group = ids.get(key) ?? [];
    group.push(d.det.id);
    ids.set(key, group);
  }
  return inventory(s).map(({ part, colour, count }) => {
    const key = part + "|" + colour;
    const detected = ids.get(key) ?? [];
    return { key, part, colour, ids: detected, added: Math.max(0, count - detected.length) };
  }).sort((a,b) => (b.ids.length + b.added) - (a.ids.length + a.added) || a.part.localeCompare(b.part));
}

export function changeCount(s: AppState, group: Group, delta: -1 | 1): Partial<AppState> {
  if (delta > 0) return { added: [...s.added, { part: group.part, colour: group.colour, count: 1 }] };
  if (group.added > 0) {
    const i = s.added.findIndex((item) => item.part === group.part && item.colour === group.colour && item.count > 0);
    return { added: s.added.map((item, index) => index === i ? { ...item, count: item.count - 1 } : item).filter((item) => item.count > 0) };
  }
  return editDets(s, group.ids.slice(-1), { deleted: true });
}

export function EditSheet({ target, onClose, onDelete }: { target: EditTarget; onClose: () => void; onDelete: (undo: UndoDeletion) => void }) {
  const s = useApp();
  const eff = effectiveDetections(s);
  const detected = eff.find((x) => x.det.id === target.ids[0]);
  const group = target.addedKey ? groupsFor(s).find((g) => g.key === target.addedKey) : undefined;
  const part = group?.part ?? detected?.part ?? "other";
  const colour = group?.colour ?? detected?.colour ?? 71;
  const n = target.ids.length + (group?.added ?? 0);

  const [tab, setTab] = useState<"shape" | "colour">("shape");
  const [chosenPart, setPart] = useState<string | undefined>(detected?.uncertain || part === "other" ? undefined : part);
  const [chosenColour, setColour] = useState(colour);

  const apply = (e: { part?: string; colour?: number; deleted?: boolean }) => {
    const before = getState();
    const matches = (item: { part: string; colour: number }) => item.part === part && item.colour === colour;
    setState((st) => {
      const patch = editDets(st, target.ids, e.deleted ? { deleted: true } : { ...e, noCandidate: false, confirmed: true });
      if (!group?.added) return patch;
      const added = st.added.filter((a) => !matches(a));
      const consumedAdded = st.consumedAdded.filter((a) => !matches(a));
      if (!e.deleted) added.push({ part: e.part ?? part, colour: e.colour ?? colour, count: group.added });
      return { ...patch, added, consumedAdded };
    });
    if (e.deleted) {
      const deletedEdits = getState().edits;
      const removed = group?.added ? before.added.filter(matches) : [];
      const consumed = group?.added ? before.consumedAdded.filter(matches) : [];
      onDelete({ count: n, restore: () => setState(st => {
        const edits = { ...st.edits };
        for (const id of target.ids) {
          if (st.recognition !== before.recognition || edits[id] !== deletedEdits[id]) continue;
          if (before.edits[id]) edits[id] = before.edits[id];
          else delete edits[id];
        }
        return { edits, added: [...st.added, ...removed], consumedAdded: [...st.consumedAdded, ...consumed] };
      }) });
    }
    onClose();
  };

  return (
    <Sheet title={n > 1 ? `改这 ${n} 块` : "改这一块"} onClose={onClose} testId="edit-sheet"
      footer={exit => <div className="rv-edit-actions">
        <BrickButton variant="danger" onClick={() => exit(() => apply({ deleted: true }))} data-testid="delete">
          <Icon name="trash" />删除{n > 1 ? `（${n} 块）` : ""}
        </BrickButton>
        <BrickButton variant="next" disabled={!chosenPart} onClick={() => chosenPart && exit(() => apply({ part: chosenPart, colour: chosenColour }))} data-testid="edit-save">
          <Icon name="check" />保存
        </BrickButton>
      </div>}>
      {n === 1 && detected && s.recognition && <div className="rv-edit-photo rv-crop">
        <Photo rec={s.recognition} ids={[detected.det.id]} highlight={new Set([detected.det.id])}
          crop={cropAround(s.recognition, [detected.det.id], 1.7, 1.8, 18)} testId="edit-crop" />
      </div>}
      <div className="edit-current">
        {chosenPart ? <PartLabel part={chosenPart} colour={chosenColour} size={56} /> : <strong>选出照片里的零件</strong>}
      </div>
      <div className="tabs">
        <button className={`tab ${tab === "shape" ? "on" : ""}`} aria-pressed={tab === "shape"} onClick={() => setTab("shape")}>换形状</button>
        <button className={`tab ${tab === "colour" ? "on" : ""}`} aria-pressed={tab === "colour"} onClick={() => setTab("colour")}>换颜色</button>
      </div>
      {tab === "shape" ? <PartPicker value={chosenPart} colour={chosenColour} onPick={setPart} /> : <ColourPicker value={chosenColour} onPick={setColour} />}
    </Sheet>
  );
}

export function AddSheet({ onClose }: { onClose: () => void }) {
  const [part, setPart] = useState<string | null>(null);
  const [colour, setColour] = useState(4);
  const [count, setCount] = useState(1);
  const add = () => {
    if (!part) return;
    setState((st) => ({ added: [...st.added, { part, colour, count }] }));
    onClose();
  };
  return (
    <Sheet title="手动添加零件" onClose={onClose} testId="add-sheet" footer={exit => <div className="sheet-confirm">
      <BrickButton variant="primary" className="wide" disabled={!part} onClick={() => exit(add)} data-testid="add-confirm">
        {part ? `加上 ${describe(part, colour, count)}` : "先选一个形状"}
      </BrickButton>
    </div>}>
      <h3>1. 选形状</h3>
      <PartPicker value={part ?? undefined} colour={colour} onPick={setPart} />
      <h3>2. 选颜色</h3>
      <ColourPicker value={colour} onPick={setColour} />
      <h3>3. 几块？</h3>
      <div className="stepper">
        <button className="btn round" onClick={() => setCount(Math.max(1, count - 1))} aria-label="少一块">
          −
        </button>
        <span className="stepper-n">{count}</span>
        <button className="btn round" onClick={() => setCount(Math.min(99, count + 1))} aria-label="多一块">
          ＋
        </button>
      </div>
    </Sheet>
  );
}
