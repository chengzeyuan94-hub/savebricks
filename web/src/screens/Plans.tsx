import { useEffect, useMemo, useState } from "react";
import { describe } from "../catalog";
import { loadLibrary, pieceCount, recommend, renderPlacements, type Library, type Plan } from "../engine";
import { effectiveDetections, inventory, inventoryCount, setState, useApp } from "../state";
import { ModelThumb, PartThumb } from "../three/Thumb";
import { Footer, Stars, TopBar } from "../ui";
import { goAddManually } from "./Results";

export function planThumbKey(p: Plan) {
  return p.key + ":" + p.match.assignment.flat().join(",");
}

export function Plans() {
  const s = useApp();
  const [lib, setLib] = useState<Library | null>(null);
  useEffect(() => {
    loadLibrary().then(setLib);
  }, []);
  const inv = useMemo(() => inventory(s), [s]);
  const recs = useMemo(() => (lib ? recommend(inv, lib) : null), [lib, inv]);
  const n = inventoryCount(s);
  // F5.9: would confirming the uncertain bricks (top candidate) unlock more models?
  const unlock = useMemo(() => {
    if (!lib || !recs) return null;
    const uns = effectiveDetections(s).filter((d) => d.uncertain && !d.deleted && !d.consumed && d.part !== "other");
    if (!uns.length) return null;
    const more = [...inv];
    for (const d of uns) more.push({ part: d.part, colour: d.colour, count: 1 });
    const r2 = recommend(more, lib);
    const gain = r2.ready.length - recs.ready.length;
    return gain > 0 ? { n: uns.length, gain } : null;
  }, [lib, recs, inv, s]);

  const open = (p: Plan) => setState({ screen: "detail", selected: { key: p.key, model: p.model, match: p.match, name: p.name, label: p.label } });

  return (
    <div className="screen plans">
      <TopBar title="能拼什么" onBack={() => setState({ screen: "results" })} right={<span className="muted small">{n} 块零件</span>} />
      {!recs && <p className="center muted">正在找方案…</p>}
      {recs && (
        <div className="plans-body">
          {unlock && (
            <button className="hint unlock" onClick={() => setState({ screen: "results" })} data-testid="unlock-hint">
              确认这 {unlock.n} 块不确定的零件，可以多拼 {unlock.gain} 个 ›
            </button>
          )}
          {recs.ready.length > 0 && (
            <section>
              <h2 className="sec-title">✅ 现在就能拼 <span className="muted">（{recs.ready.length}）</span></h2>
              <div className="cards" data-testid="ready-list">
                {recs.ready.map((p) => (
                  <PlanCard key={p.key} plan={p} onOpen={() => open(p)} />
                ))}
              </div>
            </section>
          )}
          {recs.ready.length === 0 && recs.almost.length > 0 && (
            <div className="empty-note" data-testid="none-ready">
              <p className="big-text">还没有能直接拼的，下面这些只差几件</p>
              <div className="row-btns">
                <button className="btn secondary" onClick={() => setState({ screen: "home" })} data-testid="retake">
                  📷 再拍一张
                </button>
                <button className="btn secondary" onClick={goAddManually} data-testid="add-manually">
                  ＋ 手动添加零件
                </button>
              </div>
            </div>
          )}
          {recs.almost.length > 0 && (
            <section>
              <h2 className="sec-title">🧩 只差几件 <span className="muted">（{recs.almost.length}）</span></h2>
              <div className="cards" data-testid="almost-list">
                {recs.almost.map((p) => (
                  <PlanCard key={p.key} plan={p} onOpen={() => open(p)} />
                ))}
              </div>
            </section>
          )}
          {recs.ready.length + recs.almost.length === 0 && (
            <div className="empty-note" data-testid="no-plans">
              <p className="big-text">现在的零件还不够拼出完整的模型</p>
              <p className="muted">再拍一些零件，或者把漏掉的手动加上。下面是最接近的几个：</p>
              <div className="row-btns">
                <button className="btn primary" onClick={() => setState({ screen: "home" })} data-testid="retake">
                  📷 再拍一张
                </button>
                <button className="btn secondary" onClick={goAddManually} data-testid="add-manually">
                  ＋ 手动添加零件
                </button>
              </div>
            </div>
          )}
          {recs.closest.length > 0 && (
            <section>
              {recs.ready.length + recs.almost.length > 0 && <h2 className="sec-title">🔍 再找几块就能拼</h2>}
              <div className="cards" data-testid="closest-list">
                {recs.closest.map((p) => (
                  <PlanCard key={p.key} plan={p} onOpen={() => open(p)} />
                ))}
              </div>
            </section>
          )}
          {recs.all.length === 0 && <p className="center muted">方案库还没有准备好。</p>}
        </div>
      )}
      <Footer />
    </div>
  );
}

function PlanCard({ plan, onOpen }: { plan: Plan; onOpen: () => void }) {
  const { model, match } = plan;
  const placements = useMemo(() => renderPlacements(model, match.assignment), [model, match]);
  const recoloured = match.assigned.flat().some(Boolean) && match.exactColourShare < 1;
  return (
    <button className="card" onClick={onOpen} data-testid="plan-card" data-plan={plan.key}>
      <span className="card-img">
        <ModelThumb k={planThumbKey(plan)} placements={placements} size={150} />
        {recoloured && <span className="badge">颜色会不一样</span>}
        {match.adaptive && <span className="badge alt">按你的零件生成</span>}
      </span>
      <span className="card-info">
        <span className="card-name">{plan.name}</span>
        {plan.label && <span className="card-label">{plan.label}</span>}
        <span className="card-meta">
          {pieceCount(model)} 块 · {model.steps.length} 步 · <Stars n={model.difficulty ?? 1} />
        </span>
        {!match.buildable && match.missing.length > 0 && (
          <span className="missing">
            还差：
            {match.missing.slice(0, 3).map((m) => (
              <span key={m.part + m.colour} className="missing-item">
                <PartThumb part={m.part} colour={m.colour} size={28} />
                {describe(m.part, m.colour, m.count)}
              </span>
            ))}
            {match.missing.length > 3 && <span className="muted">……一共还差 {match.missingCount} 块</span>}
          </span>
        )}
      </span>
    </button>
  );
}
