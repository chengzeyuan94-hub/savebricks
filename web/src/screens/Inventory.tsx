import { useState } from "react";
import { colourHex, colourName, partName } from "../catalog";
import { useDeletionToast } from "./UndoToast";
import { Icon } from "../design/UI";
import { BrickButton, BrickCard, StatusBadge } from "../design/Bricks";
import bricks from "../assets/illustrations/photo-guide.svg?url";
import { effectiveDetections, getNavigation, inventoryCounts, setState, useApp } from "../state";
import { PartThumb } from "../three/Thumb";
import { Photo, cropAround, TopBar } from "../ui";
import { AddSheet, changeCount, EditSheet, groupsFor, type EditTarget } from "./InventorySheets";
import "./result-views.css";

const labels = { ready: "可用", missing: "待确认", unknown: "不认识" };
type Tab = keyof typeof labels;

export function Inventory() {
  const s = useApp();
  const [tab, setTab] = useState<Tab>(() => getNavigation().anchor === "inventory-pending" ? "missing" : "ready");
  const [adding, setAdding] = useState(false);
  const { toast, offerUndo } = useDeletionToast();
  const [edit, setEdit] = useState<EditTarget | null>(null);
  const [limit, setLimit] = useState(25);
  const groups = groupsFor(s);
  const live = effectiveDetections(s).filter((d) => !d.deleted && !d.consumed);
  const uncertain = live.filter((d) => d.part !== "other" && d.uncertain);
  const unknown = live.filter((d) => d.part === "other");
  const { available, pending } = inventoryCounts(s);
  const counts = { ready: available, missing: pending, unknown: unknown.length };
  const current = tab === "missing" ? uncertain : unknown;
  const shown = tab === "ready" ? groups.length : current.length;

  return <main className="screen rv-screen rv-inventory">
    <TopBar title="我的零件" />
    <BrickCard as="section" className="rv-stock-summary">
      <svg className="rv-stock-cubes" viewBox="0 0 100 74" aria-hidden="true">
        <use href={`${bricks}#guide-bar`} transform="translate(18 13) rotate(-8) scale(1.4)" fill="var(--brick-red)" />
        <use href={`${bricks}#guide-tile`} transform="translate(6 45) rotate(-9) scale(1.23)" fill="var(--brick-yellow)" />
        <use href={`${bricks}#guide-rail`} transform="translate(50 48) rotate(5) scale(1.12)" fill="var(--brick-blue)" />
      </svg>
      <h2>可用 <b>{available}</b> 块</h2>
    </BrickCard>
    <div className="rv-stock-actions">
      <BrickButton variant="secondary" onClick={() => setAdding(true)} data-testid="inventory-add"><Icon name="plus" size={21} />手动添加</BrickButton>
      <BrickButton variant="primary" onClick={() => setState({ screen: "photo-guide", photoMode: "append" })} data-testid="inventory-photo"><Icon name="camera" size={22} />补拍一张</BrickButton>
    </div>
    <div className="rv-stock-tabs" id="inventory-pending" role="tablist" aria-label="识别把握度">{(Object.keys(labels) as Tab[]).map((key) =>
      <button key={key} role="tab" aria-selected={key === tab} onClick={() => { setTab(key); setLimit(25); }} data-testid={`inventory-tab-${key}`}>
        <StatusBadge tone={key === "missing" ? "confirm" : key} className="rv-stock-badge">
          <span>{labels[key]}</span><b>{counts[key]}</b>
        </StatusBadge>
      </button>)}</div>
    <div className="rv-stock-rows" role="tabpanel" aria-label={labels[tab]}>
      {tab === "ready" ? groups.slice(0, limit).map((g) => {
        const quantity = g.ids.length + g.added;
        return <div key={g.key} className="rv-stock-row" data-testid="inventory-item">
          <button className="rv-stock-part" onClick={() => setEdit({ ids: g.ids, addedKey: g.key })} aria-label={`修改${colourName(g.colour)}${partName(g.part)}`}>
            <PartThumb part={g.part} colour={g.colour} size={58} />
            <span><b>{partName(g.part)}</b><small><i style={{ background: colourHex(g.colour) }} />{colourName(g.colour)}</small></span>
          </button>
          <div className="rv-count-controls">
            <button aria-label={`减少一块${partName(g.part)}`} onClick={() => setState((st) => changeCount(st, g, -1))}><Icon name="minus" size={18} /></button>
            <b>{quantity}</b>
            <button aria-label={`增加一块${partName(g.part)}`} onClick={() => setState((st) => changeCount(st, g, 1))}><Icon name="plus" size={18} /></button>
          </div>
        </div>;
      }) : current.slice(0, limit).map((d) =>
        <button key={d.det.id} className="rv-stock-row rv-detection-row" data-testid="inventory-detection" data-detection={d.det.id} onClick={() => setEdit({ ids: [d.det.id] })}>
          {s.recognition && <Photo rec={s.recognition} ids={[d.det.id]} highlight={new Set([d.det.id])} crop={cropAround(s.recognition, [d.det.id], 1.45, 1, 10)} />}
          <span><b>{d.part === "other" ? "辨认这一块" : partName(d.part)}</b><small><i style={{ background: colourHex(d.colour) }} />{colourName(d.colour)}</small></span>
          <span className="rv-row-link">{d.part === "other" ? "辨认" : "确认"}<Icon name="chevron-right" size={14} /></span>
        </button>
      )}
      {!shown && <p className="rv-empty">{tab === "ready" ? "还没有已确认的零件" : tab === "missing" ? "没有待确认的零件" : "没有不认识的零件"}</p>}
      {shown > limit && <button className="btn ghost wide" onClick={() => setLimit(limit + 25)}>再看 {Math.min(shown - limit, 25)} 项</button>}
    </div>
    {toast}
    {edit && <EditSheet onDelete={offerUndo} target={edit} onClose={() => setEdit(null)} />}
    {adding && <AddSheet onClose={() => setAdding(false)} />}
  </main>;
}
