import { useMemo, useRef, useState } from "react";
import { catalog, colourHex, colourName, describe, partName } from "../catalog";
import { ColourPicker, PartPicker } from "../pickers";
import { effectiveDetections, setState, useApp, type AppState } from "../state";
import { PartThumb } from "../three/Thumb";
import type { DetectionEdit, Recognition } from "../types";
import { groupUncertain, type UncertainItem } from "../uncertain";
import { cropAround, Footer, PartLabel, Photo, Sheet, TopBar } from "../ui";

interface Group {
  key: string;
  part: string;
  colour: number;
  ids: string[];
  added: number;
}

type EditTarget = { ids: string[]; addedKey?: undefined } | { ids: []; addedKey: string };

function editDets(s: AppState, ids: string[], e: DetectionEdit) {
  const edits = { ...s.edits };
  for (const id of ids) edits[id] = { ...edits[id], ...e };
  return { edits };
}

let openAddOnce = false;
/** Open the results screen with the "手动添加" sheet already open. */
export function goAddManually() {
  openAddOnce = true;
  setState({ screen: "results" });
}

export function Results() {
  const s = useApp();
  const rec = s.recognition!;
  const [sel, setSel] = useState<string | null>(null); // group key or "u:<detId>"
  const [selDet, setSelDet] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditTarget | null>(null);
  const [adding, setAdding] = useState(() => {
    const o = openAddOnce;
    openAddOnce = false;
    return o;
  });
  const [showOther, setShowOther] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const eff = useMemo(() => effectiveDetections(s), [s]);
  const live = eff.filter((d) => !d.deleted && !d.consumed);
  const uncertain = live.filter((d) => d.uncertain && d.part !== "other");
  const others = live.filter((d) => d.part === "other");
  const usable = live.filter((d) => !d.uncertain && d.part !== "other");
  const recognised = live.filter((d) => d.part !== "other").length;

  const uItems = useMemo(() => groupUncertain(uncertain), [uncertain]);
  const [limit, setLimit] = useState(PAGE);
  const [invLimit, setInvLimit] = useState(30);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  /** a resolved card disappears without pulling the next one in */
  const resolved = () => setLimit((l) => Math.max(0, l - 1));
  const confirmAll = () =>
    setState((st) => {
      const edits = { ...st.edits };
      for (const d of effectiveDetections(st)) if (d.uncertain && !d.deleted && d.part !== "other") edits[d.det.id] = { ...edits[d.det.id], part: d.part, confirmed: true };
      return { edits };
    });

  const groups = useMemo(() => {
    const m = new Map<string, Group>();
    for (const d of usable) {
      const k = `${d.part}|${d.colour}`;
      const g = m.get(k) ?? { key: k, part: d.part, colour: d.colour, ids: [], added: 0 };
      g.ids.push(d.det.id);
      m.set(k, g);
    }
    for (const a of s.added) {
      const k = `${a.part}|${a.colour}`;
      const used = s.consumedAdded.filter((c) => c.part === a.part && c.colour === a.colour).reduce((t, c) => t + c.count, 0);
      const g = m.get(k) ?? { key: k, part: a.part, colour: a.colour, ids: [], added: 0 };
      g.added += Math.max(0, a.count - used);
      m.set(k, g);
    }
    return [...m.values()].filter((g) => g.ids.length + g.added > 0).sort((a, b) => b.ids.length + b.added - (a.ids.length + a.added) || a.part.localeCompare(b.part));
  }, [usable, s.added, s.consumedAdded]);

  const groupOf = (id: string) => {
    const d = eff.find((x) => x.det.id === id);
    if (!d) return null;
    if (d.part === "other") return "other";
    if (d.uncertain) {
      const idx = uItems.findIndex((it) => it.members.some((m) => m.det.id === id));
      if (idx >= limit) setLimit(idx + 1);
      const it = uItems[idx];
      return it && it.members.length > 1 && !expanded.has(it.key) ? `ug:${it.key}` : `u:${id}`;
    }
    const key = `${d.part}|${d.colour}`;
    const gi = groups.findIndex((g) => g.key === key);
    if (gi >= invLimit) setInvLimit(gi + 1);
    return key;
  };

  const highlight = useMemo(() => {
    if (!sel) return new Set<string>();
    if (sel.startsWith("u:")) return new Set([sel.slice(2)]);
    if (sel.startsWith("ug:")) return new Set(uItems.find((it) => it.key === sel.slice(3))?.members.map((m) => m.det.id) ?? []);
    if (sel === "other") return new Set(others.map((d) => d.det.id));
    return new Set(groups.find((g) => g.key === sel)?.ids ?? []);
  }, [sel, groups, others, uItems]);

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
    <div className="screen results">
      <TopBar title="认出的零件" onBack={() => setState({ screen: "home" })} />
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
            认出了 <b>{recognised}</b> 块，其余没认出的不会用到
          </p>
          {rec.crowded && (
            <p className="hint warn" data-testid="crowded-hint">
              零件叠在一起了，摊开一点再拍会认得更多
            </p>
          )}

          {uncertain.length > 0 && (
            <section className="group-sec" data-testid="uncertain-section">
              <h2>
                不确定的零件 <span className="muted">（{uncertain.length} 块）点一下正确的</span>
              </h2>
              <div className="bulk-box">
                <button className="btn outline wide" onClick={confirmAll} data-testid="confirm-all">
                  不确定的都按第一个猜测算
                </button>
                <span className="muted small">可能有错，拼的时候对照一下</span>
              </div>
              {uItems.slice(0, limit).map((it) =>
                it.members.length > 1 ? (
                  <UnsureGroup
                    key={it.key}
                    item={it}
                    rec={rec}
                    on={sel === `ug:${it.key}`}
                    expanded={expanded.has(it.key)}
                    onTap={() => tapItem(`ug:${it.key}`)}
                    onYes={() => (setState((st) => editDets(st, it.members.map((m) => m.det.id), { part: it.part, confirmed: true })), resolved())}
                    onNo={() => setExpanded((e) => new Set(e).add(it.key))}
                    renderMember={(d) => <UnsureCard key={d.det.id} d={d} rec={rec} on={sel === `u:${d.det.id}`} testId="uncertain-member" onTap={() => tapItem(`u:${d.det.id}`)} onEdit={() => setEdit({ ids: [d.det.id] })} />}
                  />
                ) : (
                  <UnsureCard
                    key={it.key}
                    d={it.members[0]}
                    rec={rec}
                    on={sel === `u:${it.members[0].det.id}`}
                    testId="uncertain-item"
                    onTap={() => tapItem(`u:${it.members[0].det.id}`)}
                    onEdit={() => setEdit({ ids: [it.members[0].det.id] })}
                    onResolved={resolved}
                  />
                ),
              )}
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
                <button className="btn small" onClick={() => (g.ids.length ? setEdit({ ids: g.ids }) : setEdit({ ids: [], addedKey: g.key }))} data-testid="edit-group">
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
                其他零件 {others.length} 块（用不上）{showOther ? "▲" : "▼"}
              </button>
              {showOther && <p className="muted small">这些零件不在我们认识的范围里，搭建时不会用到。</p>}
            </section>
          )}
          <Footer />
        </div>
      </div>

      <div className="bottom-bar">
        <button className="btn primary big" onClick={() => setState({ screen: "plans" })} data-testid="see-plans">
          看看能拼什么
        </button>
      </div>

      {edit && <EditSheet target={edit} onClose={() => setEdit(null)} />}
      {adding && <AddSheet onClose={() => setAdding(false)} />}
    </div>
  );
}

const PAGE = 10;

type Eff = ReturnType<typeof effectiveDetections>[number];

function UnsureCard({ d, rec, on, testId, onTap, onEdit, onResolved }: { d: Eff; rec: Recognition; on: boolean; testId: string; onTap: () => void; onEdit: () => void; onResolved?: () => void }) {
  const done = () => onResolved?.();
  return (
    <div data-key={`u:${d.det.id}`} className={`unsure-card ${on ? "on" : ""}`} data-testid={testId}>
      <button className="unsure-crop" onClick={onTap} aria-label="在照片上看">
        <Photo rec={rec} ids={[d.det.id]} highlight={new Set([d.det.id])} crop={cropAround(rec, [d.det.id], 1.5, 1, 14)} />
      </button>
      <div className="unsure-body">
        <div className="unsure-choices">
          {(d.det.candidates.length ? d.det.candidates : [{ part: d.part, score: d.det.confidence }])
            .filter((c) => c.part !== "other")
            .slice(0, 3)
            .map((c) => (
              <button key={c.part} className="choice" onClick={() => (setState((st) => editDets(st, [d.det.id], { part: c.part, confirmed: true })), done())} data-testid="candidate">
                <PartThumb part={c.part} colour={d.colour} size={40} />
                <span>{partName(c.part)}</span>
              </button>
            ))}
          <button className="choice" onClick={onEdit}>
            <span className="choice-icon">🔍</span>
            <span>都不对</span>
          </button>
          <button className="choice del" onClick={() => (setState((st) => editDets(st, [d.det.id], { deleted: true })), done())} data-testid="not-brick">
            <span className="choice-icon">🗑️</span>
            <span>不是积木</span>
          </button>
        </div>
        <ColourChoices current={d.colour} options={d.det.colour_candidates.map((c) => c.colour)} onPick={(c) => setState((st) => editDets(st, [d.det.id], { colour: c }))} />
      </div>
    </div>
  );
}

function UnsureGroup({ item, rec, on, expanded, onTap, onYes, onNo, renderMember }: {
  item: UncertainItem<Eff>;
  rec: Recognition;
  on: boolean;
  expanded: boolean;
  onTap: () => void;
  onYes: () => void;
  onNo: () => void;
  renderMember: (d: Eff) => React.ReactNode;
}) {
  const n = item.members.length;
  return (
    <div data-key={`ug:${item.key}`} className={`unsure-group ${on ? "on" : ""}`} data-testid="uncertain-item">
      <button className="unsure-strip" onClick={onTap} aria-label="在照片上看">
        {item.members.slice(0, 4).map((m) => (
          <Photo key={m.det.id} rec={rec} ids={[m.det.id]} highlight={new Set([m.det.id])} crop={cropAround(rec, [m.det.id], 1.5, 1, 14)} />
        ))}
        {n > 4 && <span className="strip-more">+{n - 4}</span>}
      </button>
      <div className="unsure-q">
        <PartThumb part={item.part} colour={item.colour} size={48} />
        <span>
          这 <b>{n}</b> 块都是 <b>{describe(item.part, item.colour)}</b>？
        </span>
      </div>
      {!expanded ? (
        <div className="yes-no">
          <button className="btn primary" onClick={onYes} data-testid="candidate">
            是
          </button>
          <button className="btn secondary" onClick={onNo} data-testid="group-no">
            不是，一块块看
          </button>
        </div>
      ) : (
        <div className="unsure-members">{item.members.map(renderMember)}</div>
      )}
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

function EditSheet({ target, onClose }: { target: EditTarget; onClose: () => void }) {
  const s = useApp();
  const eff = effectiveDetections(s);
  let part: string, colour: number, n: number;
  if (target.addedKey) {
    const [p, c] = target.addedKey.split("|");
    part = p;
    colour = Number(c);
    n = s.added.filter((a) => a.part === p && a.colour === colour).reduce((t, a) => t + a.count, 0);
  } else {
    const d = eff.find((x) => x.det.id === target.ids[0])!;
    part = d.part;
    colour = d.colour;
    n = target.ids.length;
  }
  const [tab, setTab] = useState<"shape" | "colour">("shape");

  const apply = (e: { part?: string; colour?: number; deleted?: boolean }) => {
    if (target.addedKey) {
      setState((st) => {
        const rest = st.added.filter((a) => !(a.part === part && a.colour === colour));
        if (e.deleted) return { added: rest };
        return { added: [...rest, { part: e.part ?? part, colour: e.colour ?? colour, count: n }] };
      });
    } else {
      setState((st) => editDets(st, target.ids, { ...e, confirmed: true }));
    }
    onClose();
  };

  return (
    <Sheet title={n > 1 ? `改这 ${n} 块` : "改这一块"} onClose={onClose} testId="edit-sheet">
      <div className="edit-current">
        <PartLabel part={part} colour={colour} size={56} />
      </div>
      <div className="tabs">
        <button className={`tab ${tab === "shape" ? "on" : ""}`} onClick={() => setTab("shape")}>
          换形状
        </button>
        <button className={`tab ${tab === "colour" ? "on" : ""}`} onClick={() => setTab("colour")}>
          换颜色
        </button>
      </div>
      {tab === "shape" ? <PartPicker value={part} colour={colour} onPick={(p) => apply({ part: p })} /> : <ColourPicker value={colour} onPick={(c) => apply({ colour: c })} />}
      <button className="btn danger wide" onClick={() => apply({ deleted: true })} data-testid="delete">
        🗑️ 不是积木/删掉{n > 1 ? `（${n} 块）` : ""}
      </button>
    </Sheet>
  );
}

function AddSheet({ onClose }: { onClose: () => void }) {
  const [part, setPart] = useState<string | null>(null);
  const [colour, setColour] = useState(4);
  const [count, setCount] = useState(1);
  const add = () => {
    if (!part) return;
    setState((st) => ({ added: [...st.added, { part, colour, count }] }));
    onClose();
  };
  return (
    <Sheet title="手动添加零件" onClose={onClose} testId="add-sheet">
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
      <div className="sheet-confirm">
        <button className="btn primary big wide" disabled={!part} onClick={add} data-testid="add-confirm">
          {part ? `加上 ${describe(part, colour, count)}` : "先选一个形状"}
        </button>
      </div>
    </Sheet>
  );
}
