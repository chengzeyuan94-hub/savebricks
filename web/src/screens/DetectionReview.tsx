import { useMemo, useRef, useState } from "react";
import { catalog, colourHex, colourName, describe, partName } from "../catalog";
import { useDeletionToast } from "./UndoToast";
import { Icon } from "../design/UI";
import { AddSheet, EditSheet, editDets, groupsFor, type EditTarget } from "./InventorySheets";
import { effectiveDetections, setState, useApp } from "../state";
import { PartThumb } from "../three/Thumb";
import type { Recognition } from "../types";
import { reviewCandidates } from "../uncertain";
import { cropAround, PartLabel, Photo } from "../ui";

export function DetectionReview() {
  const s = useApp();
  const rec = s.recognition!;
  const [sel, setSel] = useState<string | null>(null); // group key or "u:<detId>"
  const [selDet, setSelDet] = useState<string | null>(null);
  const { toast, offerUndo } = useDeletionToast();
  const [edit, setEdit] = useState<EditTarget | null>(null);
  const [adding, setAdding] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const eff = useMemo(() => effectiveDetections(s), [s]);
  const live = eff.filter((d) => !d.deleted && !d.consumed);
  const uncertain = live.filter((d) => d.uncertain && d.part !== "other");
  const others = live.filter((d) => d.part === "other");
  const recognised = live.filter((d) => d.part !== "other").length;

  const uItems = uncertain.sort((a, b) => b.det.confidence - a.det.confidence);
  const [limit, setLimit] = useState(PAGE);
  const [invLimit, setInvLimit] = useState(30);
  /** a resolved card disappears without pulling the next one in */
  const resolved = () => setLimit((l) => Math.max(0, l - 1));
  const groups = useMemo(() => groupsFor(s), [s]);

  const groupOf = (id: string) => {
    const d = eff.find((x) => x.det.id === id);
    if (!d) return null;
    if (d.part === "other") return "other";
    if (d.uncertain) {
      const idx = uItems.findIndex(item => item.det.id === id);
      if (idx >= limit) setLimit(idx + 1);
      return `u:${id}`;
    }
    const key = `${d.part}|${d.colour}`;
    const gi = groups.findIndex((g) => g.key === key);
    if (gi >= invLimit) setInvLimit(gi + 1);
    return key;
  };

  const highlight = useMemo(() => {
    if (!sel) return new Set<string>();
    if (sel.startsWith("u:")) return new Set([sel.slice(2)]);
    if (sel === "other") return new Set(others.map((d) => d.det.id));
    return new Set(groups.find((g) => g.key === sel)?.ids ?? []);
  }, [sel, groups, others]);

  const tapBox = (id: string) => {
    const g = groupOf(id);
    if (!g) return;
    if (g === "other") setShowOther(true);
    setSel(g);
    setSelDet(id);
    requestAnimationFrame(() => {
      const el = listRef.current?.querySelector(`[data-key="${CSS.escape(g)}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const tapItem = (key: string) => {
    setSel(sel === key ? null : key);
    setSelDet(null);
  };

  const shown = live.map((d) => d.det.id);
  const selDetEff = selDet ? eff.find((d) => d.det.id === selDet) : null;

  return (
    <div className="results rv-review">
      <h2 className="rv-section-title">认出的零件</h2>
      <div className="results-layout">
        <div className="results-photo">
          <Photo rec={rec} ids={shown} highlight={highlight} dim={new Set(others.map((d) => d.det.id))} onTap={tapBox} testId="result-photo" lightUp />
          {selDetEff && !selDetEff.uncertain && selDetEff.part !== "other" && (
            <div className="sel-bar">
              <span>选中：{describe(selDetEff.part, selDetEff.colour)}</span>
              <button className="btn small" onClick={() => setEdit({ ids: [selDetEff.det.id] })} data-testid="edit-one">
                改这一块
              </button>
            </div>
          )}
        </div>

        <div className="results-list" ref={listRef} data-testid="result-list">
          <p className="summary" data-testid="summary">
            认出了 <b>{recognised}</b> 块{uncertain.length > 0 && <>，其中 {uncertain.length} 块待确认</>}
          </p>
          {rec.crowded && (
            <p className="hint warn" data-testid="crowded-hint">
              零件叠在一起了，摊开一点再拍会认得更多
            </p>
          )}

          {uncertain.length > 0 && (
            <section className="group-sec" id="uncertain-section" data-testid="uncertain-section">
              <h2>
                不确定的零件 <span className="muted">（{uncertain.length} 块）点一下正确的</span>
              </h2>
              {uItems.slice(0, limit).map(d => <UnsureCard
                key={d.det.id} d={d} rec={rec} on={sel === `u:${d.det.id}`} testId="uncertain-item"
                onTap={() => tapItem(`u:${d.det.id}`)} onEdit={() => setEdit({ ids: [d.det.id] })} onResolved={resolved}
              />)}
              {uItems.length > limit && (
                <button className="btn ghost wide" onClick={() => setLimit((l) => l + PAGE)} data-testid="more-uncertain">
                  再看 {Math.min(PAGE, uItems.length - limit)} 个（还有 {uItems.length - limit} 个）
                </button>
              )}
            </section>
          )}

          <section className="group-sec">
            <h2>我的零件 <span className="muted">（{groups.reduce((t, g) => t + g.ids.length + g.added, 0)} 块）</span></h2>
            {groups.length === 0 && <p className="muted">还没有可用的零件，可以手动添加。</p>}
            {groups.slice(0, invLimit).map((g) => (
              <div key={g.key} data-key={g.key} className={`inv-item ${sel === g.key ? "on" : ""}`} data-testid="inventory-item">
                <button className="inv-main" onClick={() => tapItem(g.key)}>
                  <PartLabel part={g.part} colour={g.colour} count={g.ids.length + g.added} />
                  {g.added > 0 && <span className="tag">手动加了 {g.added}</span>}
                </button>
                <button className="btn small" onClick={() => setEdit({ ids: g.ids, addedKey: g.key })} data-testid="edit-group">
                  改
                </button>
              </div>
            ))}
            {groups.length > invLimit && (
              <button className="btn ghost wide" onClick={() => setInvLimit((l) => l + 30)} data-testid="more-inventory">
                再看 {Math.min(30, groups.length - invLimit)} 种（共 {groups.length} 种）
              </button>
            )}
            <button className="btn ghost wide" onClick={() => setAdding(true)} data-testid="add-missed">
              ＋ 有漏掉的？手动添加
            </button>
          </section>

          {others.length > 0 && (
            <section className="group-sec">
              <button className="collapse" onClick={() => (setShowOther(!showOther), tapItem("other"))} data-key="other" data-testid="other-parts">
                其他零件 {others.length} 块（未入库）{showOther ? "▲" : "▼"}
              </button>
              {showOther && <p className="muted small">这些零件还没辨认出来，可以在“我的零件”里逐件辨认。</p>}
            </section>
          )}

        </div>
      </div>

      {toast}
      {edit && <EditSheet onDelete={offerUndo} target={edit} onClose={() => setEdit(null)} />}
      {adding && <AddSheet onClose={() => setAdding(false)} />}
    </div>
  );
}

const PAGE = 10;

type Eff = ReturnType<typeof effectiveDetections>[number];

function UnsureCard({ d, rec, on, testId, onTap, onEdit, onResolved }: { d: Eff; rec: Recognition; on: boolean; testId: string; onTap: () => void; onEdit: () => void; onResolved?: () => void }) {
  const done = () => onResolved?.();
  return (
    <div data-key={`u:${d.det.id}`} data-detection={d.det.id} className={`unsure-card ${on ? "on" : ""}`} data-testid={testId}>
      <button className="unsure-crop" onClick={onTap} aria-label="在照片上看">
        <Photo rec={rec} ids={[d.det.id]} highlight={new Set([d.det.id])} crop={cropAround(rec, [d.det.id], 1.5, 1, 14)} />
      </button>
      <div className="unsure-body">
        <div className="unsure-choices">
          {reviewCandidates(d)
            .map((c) => (
              <button key={c.part} className="choice" data-part={c.part} onClick={() => (setState((st) => editDets(st, [d.det.id], { part: c.part, confirmed: true })), done())} data-testid="candidate">
                <PartThumb part={c.part} colour={d.colour} size={40} />
                <span>{partName(c.part)}</span>
              </button>
            ))}
          <button className="choice" onClick={onEdit}>
            <Icon name="search" />
            <span>都不对</span>
          </button>
          <button className="choice del" onClick={() => (setState((st) => editDets(st, [d.det.id], { deleted: true })), done())} data-testid="not-brick">
            <Icon name="trash" />
            <span>不是积木</span>
          </button>
        </div>
        <ColourChoices current={d.colour} options={(d.det.colour_candidates ?? []).map((c) => c.colour)} onPick={(c) => setState((st) => editDets(st, [d.det.id], { colour: c }))} />
      </div>
    </div>
  );
}

function ColourChoices({ current, options, onPick }: { current: number; options: number[]; onPick: (c: number) => void }) {
  const list = [...new Set([current, ...options])].filter((c) => catalog().colourByCode.has(c)).slice(0, 5);
  if (list.length < 2) return null;
  return (
    <div className="unsure-colours" data-testid="uncertain-colours">
      <span className="muted small">颜色：</span>
      {list.map((c) => (
        <button key={c} className={`mini-swatch ${c === current ? "on" : ""}`} onClick={() => onPick(c)} data-testid="uncertain-colour" aria-pressed={c === current}>
          <i style={{ background: colourHex(c) }} />
          <span>{colourName(c)}</span>
        </button>
      ))}
    </div>
  );
}

