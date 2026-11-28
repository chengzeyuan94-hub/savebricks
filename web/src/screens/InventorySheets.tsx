import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrickButton } from "../design/Bricks";
import { Icon } from "../design/UI";
import { describe } from "../catalog";
import { ColourPicker, PartPicker } from "../pickers";
import { effectiveDetections, getOriginalPhotoUrl, getPhotoUrl, getState, inventory, setState, usableDetections, useApp, type AppState } from "../state";
import type { UndoDeletion } from "./UndoToast";
import type { Detection, DetectionEdit, Recognition } from "../types";
import { Photo, PartLabel, Sheet } from "../ui";
import { editCrop, FocusPhoto, type PhotoSource } from "./FocusPhoto";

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

/** Keep the outline in recognition coordinates even when the original camera image is larger. */
function EditPhoto({ rec, det }: { rec: Recognition; det: Detection }) {
  const id = det.photoId ?? "original";
  const frame = rec.photos?.find(photo => photo.id === id) ?? rec.image;
  const original = getOriginalPhotoUrl(id);
  const stored = getPhotoUrl(id);
  const [source, setSource] = useState<PhotoSource>();
  const [expanded, setExpanded] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const [side, setSide] = useState(180);

  useEffect(() => {
    let live = true;
    async function chooseSource() {
      for (const url of [original, stored]) {
        if (!url) continue;
        const image = new Image();
        image.src = url;
        try { await image.decode(); } catch { continue; }
        if (!live) return;
        // Some image decoders expose an unrotated HEIC or JPEG. Use the oriented recognition copy then.
        if (url === original && image.naturalWidth < frame.width) continue;
        const expectedWidth = image.naturalHeight * frame.width / frame.height;
        if (Math.abs(image.naturalWidth - expectedWidth) > Math.max(2, image.naturalWidth * .01)) continue;
        setSource({ url, width: image.naturalWidth, height: image.naturalHeight });
        return;
      }
    }
    void chooseSource();
    return () => { live = false; };
  }, [original, stored, frame.width, frame.height]);

  useLayoutEffect(() => {
    const node = svg.current!;
    const measure = () => setSide(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // At most two physical display pixels per source pixel, including Retina displays.
  const cssScale = 2 * (source?.width ?? frame.width) / (frame.width * (window.devicePixelRatio || 1));
  const [, , w, h] = det.bbox;
  // A quarter turn keeps long vertical pieces intact and gives them the same space as horizontal ones.
  const quarterTurn = h > 1.25 * w;
  const desired = 2.4 * (quarterTurn ? h : w);
  const cropWidth = Math.max(desired, side / cssScale);
  const limited = cropWidth > desired + 1;
  const onImageError = source?.url === original && original && stored
    ? () => setSource({ url: stored, width: frame.width, height: frame.height }) : undefined;
  return <>
    <button type="button" className="rv-edit-photo rv-crop" aria-label="全屏查看零件照片" data-testid="edit-photo-expand"
      onClick={() => setExpanded(true)} disabled={!source}>
      <Photo svgRef={svg} imageUrl={source?.url} onImageError={onImageError} rec={rec} ids={[det.id]}
        highlight={new Set([det.id])} spotlight={det.id} className={quarterTurn ? "rv-quarter-turn" : ""}
        crop={editCrop(det.bbox, cropWidth)} testId="edit-crop" />
      {limited && <small className="rv-edit-limited">原图细节有限</small>}
      <span className="rv-edit-expand"><Icon name="search" size={18} />放大</span>
    </button>
    {expanded && source && <Sheet title="零件照片" className="rv-edit-full" testId="edit-photo-fullscreen" onClose={() => setExpanded(false)}>
      <FocusPhoto rec={rec} active={det.id} editSource={source} onImageError={onImageError} />
      <p className="rv-photo-gestures">双指缩放，拖动查看周围</p>
    </Sheet>}
  </>;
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
  const initialPart = detected?.uncertain || part === "other" ? undefined : part;
  const [chosenPart, setPart] = useState(initialPart);
  const [chosenColour, setColour] = useState(colour);
  const changed = chosenPart !== initialPart || chosenColour !== colour;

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
        <button type="button" className="rv-edit-delete" onClick={() => exit(() => apply({ deleted: true }))} data-testid="delete">
          <Icon name="trash" size={18} />删除{n > 1 ? `（${n} 块）` : ""}
        </button>
        <BrickButton variant="next" disabled={changed && !chosenPart} data-testid="edit-save"
          onClick={() => exit(changed && chosenPart ? () => apply({ part: chosenPart, colour: chosenColour }) : onClose)}>
          <Icon name="check" />{!changed ? "完成" : chosenPart ? "保存" : "先选形状再保存"}
        </BrickButton>
      </div>}>
      <div className="rv-edit-overview">
        {n === 1 && detected && s.recognition && <EditPhoto key={detected.det.id} rec={s.recognition} det={detected.det} />}
        <div className="edit-current">
          {chosenPart ? <PartLabel part={chosenPart} colour={chosenColour} size={56} /> : <strong>选出照片里的零件</strong>}
        </div>
      </div>
      <div className="tabs">
        <button className={`tab ${tab === "shape" ? "on" : ""}`} aria-pressed={tab === "shape"} onClick={() => setTab("shape")}>换形状</button>
        <button className={`tab ${tab === "colour" ? "on" : ""}`} aria-pressed={tab === "colour"} onClick={() => setTab("colour")}>换颜色</button>
      </div>
      <div className="rv-edit-choices">{tab === "shape" ? <PartPicker value={chosenPart} colour={chosenColour} onPick={setPart} /> : <ColourPicker value={chosenColour} onPick={setColour} />}</div>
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
