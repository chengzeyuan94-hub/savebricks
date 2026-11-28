import { useEffect, useMemo, useState } from "react";
import { describe } from "../catalog";
import { AlternateColour } from "../design/AlternateColour";
import { Icon } from "../design/UI";
import { BrickButton, BrickCard, StatusBadge } from "../design/Bricks";
import { loadLibrary, recommend, type Library, type Plan, type Recommendations } from "../engine";
import { effectiveDetections, inventory, setState, useApp } from "../state";
import { LibraryThumb, PartThumb } from "../three/Thumb";
import { warmViewerOnIdle } from "../three/LazyViewer";
import { TopBar } from "../ui";
import { AddSheet } from "./InventorySheets";
import "./result-views.css";

export function useRecommendations() {
  const s = useApp();
  const [lib, setLib] = useState<Library | null>(null);
  useEffect(() => { void loadLibrary().then(setLib); }, []);
  const stock = useMemo(() => inventory(s), [s.recognition, s.edits, s.added, s.consumedAdded, s.consumedDetections]);
  const recs = useMemo(() => lib && recommend(stock, lib), [lib, stock]);
  return { recs, stock, lib, count: stock.reduce((n, x) => n + x.count, 0) };
}

export function openPlan(plan: Plan, detailReturn: "results" | "plans") {
  const { key, name, label, model, match } = plan;
  setState({ screen: "detail", detailReturn, selected: { key, name, label, model, match } });
}

export function MissingParts({ parts }: { parts: Plan["match"]["missing"] }) {
  return (
    <ul className="rv-missing-list" aria-label="缺少的零件">
      {parts.map((m) => <li key={m.part + ":" + m.colour}>
        <PartThumb part={m.part} colour={m.colour} size={48} />
        <span>{describe(m.part, m.colour)} <b>×{m.count}</b></span>
      </li>)}
    </ul>
  );
}

export function nextLargerPlan(recs: Recommendations) {
  const tiers = recs.smallTiers;
  if (!tiers?.next) return;
  const parts = tiers.next.match.missing;
  const count = parts.reduce((total, part) => total + part.count, 0);
  if (count > 0) return { plan: tiers.next, parts, count };
}

function PlanCard({ plan, missingCount = plan.match.missingCount }: { plan: Plan; missingCount?: number }) {
  const from = useApp().screen === "results" ? "results" : "plans";
  const m = plan.match;
  const tone = plan.colourStatus ?? (m.buildable ? "ready" : "missing");
  return (
    <BrickCard as="button" className="rv-plan-card" onClick={() => openPlan(plan, from)} data-testid="plan-card" data-plan={plan.key}>
      <div className="rv-plan-picture"><LibraryThumb model={plan.model} size={144} adaptive={plan.match.adaptive} /></div>
      <strong>{plan.name}</strong>
      <span className="rv-meta">{plan.label || `${m.pieces} 块 · ${plan.model.steps.length} 步`}</span>
      {tone === "alternate" ? <AlternateColour fixedMissing={plan.fixedMissing ?? []} /> : <StatusBadge tone={tone}>
        {tone === "missing" ? `差 ${missingCount} 块` : "能拼！"}
      </StatusBadge>}
      {tone === "ready" && plan.substituted && <small className="rv-colour-note">会用你手上的颜色</small>}
    </BrickCard>
  );
}

function PlanRail({ cards, label, testId }: { cards: Plan[]; label: string; testId?: string }) {
  const [limit, setLimit] = useState(6);
  return <div className="rv-card-rail" data-testid={testId} aria-label={label}>
    {cards.slice(0, limit).map(p => <PlanCard key={p.key} plan={p} />)}
    {cards.length > limit && <button className="rv-more" onClick={() => setLimit(n => n + 8)}>更多图纸<Icon name="next" size={20} /></button>}
  </div>;
}

function GroupHeading({ icon, title, count }: { icon: string; title: string; count?: number }) {
  return <div className="rv-group-heading"><span className="rv-group-mark"><Icon name={icon} size={20} /></span>
    <h3>{title}</h3>{count !== undefined && <small>{count} 张图纸</small>}
  </div>;
}

const groups = [
  { key: "ready", title: "马上能拼", icon: "check", test: "ready-list" },
  { key: "almost", title: "只差几件", icon: "parts-stack", test: "almost-list" },
  { key: "closest", title: "最接近的图纸", icon: "search", test: "closest-list" },
] as const;

export function RecommendationRecovery({ title, testId }: { title?: string; testId?: string }) {
  const [adding, setAdding] = useState(false);
  return <div className={title ? "rv-empty" : "rv-recovery"} data-testid={testId}>
    {title && <strong>{title}</strong>}
    <div className="rv-inline-actions">
      <BrickButton variant="secondary" onClick={() => setState({ screen: "photo-guide", photoMode: "append" })} data-testid="retake"><Icon name="camera" />补拍一张</BrickButton>
      <BrickButton variant="secondary" onClick={() => setAdding(true)} data-testid="add-manually"><Icon name="plus" />手动添加</BrickButton>
    </div>
    {adding && <AddSheet onClose={() => setAdding(false)} />}
  </div>;
}

export function RecommendationGroups({ recs, except, showRecovery = true }: { recs: Recommendations; except?: string; showRecovery?: boolean }) {
  // Empty results omit this component. A target hero can also open Detail on its own.
  const hasCards = Boolean(except || recs.ready.length || recs.almost.length || recs.closest.length);
  useEffect(() => hasCards ? warmViewerOnIdle() : undefined, [hasCards]);
  function renderGroup({ key, title, icon, test }: typeof groups[number], skip?: Set<string>) {
    const cards = recs[key].filter(p => p.key !== except && !skip?.has(p.key));
    if (!cards.length) return null;
    return <section key={key} className={`rv-recommend-group rv-group-${key}`}>
      <GroupHeading title={title} icon={icon} count={cards.length} />
      <PlanRail cards={cards} label={title} testId={test} />
    </section>;
  }
  const tiers = recs.smallTiers;
  if (tiers) {
    const immediate = tiers.immediate.filter(p => p.key !== except);
    const next = tiers.next?.key === except ? undefined : nextLargerPlan(recs);
    const featured = new Set(tiers.immediate.map(p => p.key));
    if (tiers.next) featured.add(tiers.next.key);
    const otherAlmost = renderGroup(groups[1], featured);
    if (!immediate.length && !next && !otherAlmost) return null;
    return <div className="rv-recommendations" data-testid="small-tiers">
      {immediate.length > 0 && <section className="rv-recommend-group rv-group-exact" data-testid="ready-list">
        <GroupHeading title="马上能拼" icon="check" count={immediate.length} />
        <PlanRail cards={immediate} label="马上能拼" />
      </section>}
      {next && <section className="rv-recommend-group rv-group-almost">
        <GroupHeading icon="parts-stack" title={`再找 ${next.count} 块就能拼`} />
        <div className="rv-next-tier" data-testid={next.count <= 3 ? "almost-list" : "closest-list"}>
          <PlanCard plan={next.plan} missingCount={next.count} /><MissingParts parts={next.parts} />
        </div>
      </section>}
      {otherAlmost && <section className="rv-other-plans" data-testid="other-plans">
        <h2 className="rv-section-title">其他图纸</h2>
        {otherAlmost}
      </section>}
    </div>;
  }
  return (
    <div className="rv-recommendations">
      {showRecovery && !recs.ready.length && <RecommendationRecovery title={recs.almost.length ? "再找几块就能拼" : "还需要一些零件"} testId={recs.almost.length ? "none-ready" : "no-plans"} />}
      {groups.map(group => renderGroup(group))}
    </div>
  );
}

export function Plans() {
  const s = useApp();
  const { recs, stock, lib, count } = useRecommendations();
  const unlock = useMemo(() => {
    if (!lib || !recs || s.target) return 0;
    const uncertain = effectiveDetections(s).filter((d) => d.uncertain && !d.consumed && !d.deleted && d.part !== "other");
    if (!uncertain.length) return 0;
    const possible = recommend([...stock, ...uncertain.map((d) => ({ part: d.part, colour: d.colour, count: 1 }))], lib);
    const available = new Set(recs.ready.map((p) => p.key));
    return possible.ready.filter((p) => !available.has(p.key)).length;
  }, [s, stock, recs, lib]);
  const review = () => {
    setState({ screen: "inventory" }, "forward", "inventory-pending");
  };
  return <main className="screen rv-screen">
    <TopBar title="能拼什么" onBack={() => setState({ screen: "results" }, "back")} right={<span className="rv-meta">{count} 块</span>} />
    {count < 9 && !recs?.smallTiers && <p className="rv-warning">再多倒一些零件拍一张</p>}
    {unlock > 0 && <button className="rv-review-link" onClick={review} data-testid="unlock-hint">
      <Icon name="search" size={18} />核对待确认零件，还有机会拼 {unlock} 个<Icon name="chevron-right" size={16} />
    </button>}
    {recs ? <RecommendationGroups recs={recs} /> : <p className="rv-loading">正在匹配图纸…</p>}
  </main>;
}
