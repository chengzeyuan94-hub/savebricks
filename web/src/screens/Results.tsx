import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { AlternateColour } from "../design/AlternateColour";
import { Icon } from "../design/UI";
import { BrickButton, BrickCard, StatusBadge } from "../design/Bricks";
import type { Plan, Recommendations } from "../engine";
import { importantColours } from "../recommend";
import { demoPhotoNotice, isMock } from "../demo-mode";
import { photoQualityAdvice } from "../photo-quality";
import { inventoryCounts, unreviewedDetections, setState, useApp, type EffDet } from "../state";
import { LibraryThumb } from "../three/Thumb";
import type { TargetChoice } from "../types";
import { TopBar } from "../ui";
import { canBatchWithPhoto, neededConfirmations, reviewCandidates, type PendingBrick } from "../uncertain";
import { useBatchContrast } from "./use-batch-contrast";
import { TargetReview } from "./TargetReview";
import { MissingParts, nextLargerPlan, openPlan, RecommendationGroups, RecommendationRecovery, useRecommendations } from "./Plans";
import "./result-views.css";

function candidatesFor(target: TargetChoice, recs: Recommendations) {
  if (target.planId) return recs.all.filter((p) => p.model.id === target.planId || p.key === target.planId);
  return recs.all.filter((p) => {
    if (p.match.adaptive) return false;
    const category = p.model.category;
    return (category === "box" || category === "base" ? category : "toy") === target.category;
  });
}

function MissingDisclosure({ parts, initialOpen, label, reviewing, following }: {
  parts: Plan["match"]["missing"]; initialOpen: boolean; label: string; reviewing: boolean;
  following: RefObject<HTMLDivElement | null>;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [present, setPresent] = useState(initialOpen);
  const panel = useRef<HTMLDivElement>(null);
  const slide = useRef<Animation | null>(null);
  const flow = useRef<Animation | null>(null);
  function toggle() {
    const list = panel.current!;
    const rest = following.current!;
    const reducing = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const before = rest.getBoundingClientRect().top;
    const opacity = present ? getComputedStyle(list).opacity : "0";
    flow.current?.cancel();
    slide.current?.cancel();
    // Lay out the final positions once. Only the two compositor transforms move between them.
    flushSync(() => { setOpen(!open); setPresent(!open || !reducing); });
    if (reducing) return;
    const offset = before - rest.getBoundingClientRect().top;
    const timing = { duration: 170, easing: "ease-out" };
    flow.current = rest.animate([{ transform: `translate3d(0,${offset}px,0)` }, { transform: "none" }], timing);
    slide.current = list.animate([
      { opacity, transform: open ? "none" : "translate3d(0,-6px,0)" },
      { opacity: open ? 0 : 1, transform: open ? "translate3d(0,-6px,0)" : "none" },
    ], timing);
    if (open) slide.current.onfinish = () => setPresent(false);
  }
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const settle = () => {
      if (preference.matches) { slide.current?.finish(); flow.current?.finish(); }
    };
    preference.addEventListener("change", settle);
    return () => {
      preference.removeEventListener("change", settle);
      slide.current?.cancel();
      flow.current?.cancel();
    };
  }, []);
  return <div className="rv-shortage">
    <button className="rv-missing-toggle" aria-expanded={open} onClick={toggle}>
      <Icon name={reviewing ? "question" : "parts-stack"} size={22} /><span>{label}</span>
      <small>{open ? "收起" : "零件清单"}</small><Icon name={open ? "minus" : "chevron-right"} size={18} />
    </button>
    <div ref={panel} className="rv-missing-panel" hidden={!present} aria-hidden={!open}>
      {present && <MissingParts parts={parts} />}
    </div>
  </div>;
}

function TargetResult({ plan, unresolved, soloSmall, nextLarger, following }: {
  following: RefObject<HTMLDivElement | null>; plan: Plan; unresolved: EffDet[]; soloSmall: boolean; nextLarger?: ReturnType<typeof nextLargerPlan>;
}) {
  const s = useApp();
  const [checked, setChecked] = useState<number | null>(null);
  const m = plan.match;
  const colourStatus = plan.colourStatus ?? (m.buildable ? "ready" : "missing");
  const { pending, needed } = useMemo(() => {
    const strict = plan.confirmationMissing ?? m.missing;
    const strictPending = neededConfirmations(unresolved, strict, importantColours(plan.model));
    const required = strict.reduce((sum, group) => sum + group.count, 0);
    if (required > 0 && strictPending.length === required) return { pending: strictPending, needed: strict };
    return { pending: neededConfirmations(unresolved, m.missing, new Set()), needed: m.missing };
  }, [plan, m, unresolved]);
  const canConfirm = colourStatus !== "alternate" && pending.length > 0;
  const distinct = useBatchContrast(canConfirm || checked !== null ? s.recognition : undefined);
  const requiredCount = needed.reduce((sum, item) => sum + item.count, 0);
  const after = requiredCount - pending.length;
  const badge = colourStatus === "ready" ? "能拼！" : colourStatus === "alternate" ? "换个颜色也能拼" : `还差 ${nextLarger?.count ?? m.missingCount} 块`;
  const tone = colourStatus;
  function confirm(items: PendingBrick<EffDet>[]) {
    let accepted = 0;
    setState(st => {
      if (s.recognition !== st.recognition) return {};
      const live = new Map(unreviewedDetections(st).map(d => [d.det.id, d]));
      const edits = { ...st.edits };
      for (const { detection, choice } of items) {
        const id = detection.det.id;
        const current = live.get(id);
        if (!current || !reviewCandidates(current).some(c => c.part === choice.part)) continue;
        if (items.length > 1 && !canBatchWithPhoto({ detection: current, choice }, distinct)) continue;
        edits[id] = { ...edits[id], ...choice, confirmed: true };
        live.delete(id);
        accepted++;
      }
      return { edits };
    });
    setChecked(n => n === null ? null : n + accepted);
  }
  return <>
    {soloSmall && !canConfirm && <h2 className="rv-tier-title">马上能拼</h2>}
    {nextLarger && !canConfirm && <h2 className="rv-tier-title">再找 {nextLarger.count} 块就能拼</h2>}
    <BrickCard as="section" className="rv-result-hero" data-testid="target-result" data-plan={plan.model.id}>
      <div className="rv-hero-main">
        <div className="rv-hero-model"><LibraryThumb model={plan.model} size={192} adaptive={plan.match.adaptive} /></div>
        <div className="rv-hero-title">
          <h2>{plan.name}</h2>
          <p>{m.buildable ? `要用 ${m.pieces} 块，你都有` : `已找到 ${m.pieces - (nextLarger?.count ?? m.missingCount)} / ${m.pieces} 块`}</p>
        </div>
      </div>
      {canConfirm ? <p className="rv-hero-note" data-testid="review-status">{pending.length} 块待核对{after > 0 && `，另缺 ${after} 块`}</p>
        : tone === "alternate" ? <AlternateColour badgeClass="brick-status-text" fixedMissing={plan.fixedMissing ?? []} />
        : <StatusBadge className="brick-status-text" tone={tone}>{badge}</StatusBadge>}
      {tone === "ready" && plan.substituted && <p className="rv-hero-note">会用你手上的颜色</p>}
      <BrickButton variant={canConfirm ? "yellow" : m.buildable ? "primary" : "secondary"} className="rv-primary-action" onClick={() => canConfirm ? setChecked(0) : openPlan(plan, "results")} data-testid="target-action">
        <Icon name={canConfirm ? "search" : m.buildable ? "play" : "brick"} />{canConfirm ? "先确认" : m.buildable ? "开始拼" : "查看图纸"}
      </BrickButton>
    </BrickCard>
    {colourStatus !== "alternate" && needed.length > 0 && <MissingDisclosure
      parts={needed} initialOpen={Boolean(nextLarger)} following={following} reviewing={canConfirm}
      label={canConfirm ? (after ? `${pending.length} 块待确认，另缺 ${after} 块` : `${pending.length} 块待确认`) : `还差 ${requiredCount} 块`} />}
    {s.recognition && checked !== null && <TargetReview pending={canConfirm ? pending : []} rec={s.recognition} checked={checked} distinct={distinct}
      onClose={() => setChecked(null)} onAccept={confirm} onSkip={id => {
        setState(st => {
          if (s.recognition !== st.recognition || !unreviewedDetections(st).some(d => d.det.id === id)) return {};
          return { edits: { ...st.edits, [id]: { ...st.edits[id], noCandidate: true } } };
        });
      }} />}
  </>;
}

function WithTarget({ target, recs }: { target: TargetChoice; recs: Recommendations }) {
  const s = useApp();
  const following = useRef<HTMLDivElement>(null);
  const candidates = candidatesFor(target, recs);
  // A category selection commits to one actual plan for this visit, including while resolving its bricks.
  const [planId] = useState(() => candidates[0]?.key);
  const plan = candidates.find((p) => p.key === planId) ?? candidates[0];
  const unresolved = useMemo(() => unreviewedDetections(s), [s]);
  return <div data-testid="result-list">
    {plan ? <TargetResult following={following} plan={plan} unresolved={unresolved}
      soloSmall={recs.smallTiers?.immediate.length === 1 && recs.smallTiers.immediate[0].key === plan.key}
      nextLarger={recs.smallTiers?.next?.key === plan.key ? nextLargerPlan(recs) : undefined} /> : <p className="rv-warning">这张图纸暂时无法使用，可以看看其他图纸。</p>}
    <div ref={following} className="rv-target-following">
      {(!recs.smallTiers || recs.smallTiers.immediate.some(p => p.key !== plan?.key)) && <h2 className="rv-section-title">其他能拼的</h2>}
      <RecommendationGroups recs={recs} except={plan?.key} />
      <BrickButton variant="secondary" className="wide" onClick={() => setState({ screen: "inventory" })}>查看我的零件</BrickButton>
    </div>
  </div>;
}

function BrowseResults({ recs, qualityWarning }: { recs: Recommendations | null; qualityWarning: boolean }) {
  const s = useApp();
  const { available, pending } = inventoryCounts(s);
  const emptyPhoto = s.recognition?.detections.length === 0;
  const noStock = available === 0 && pending === 0;
  const hasRecommendations = recs && !noStock && (recs.ready.length + recs.almost.length + recs.closest.length > 0);
  const crowded = s.recognition?.crowded;
  const photoAdvice = !qualityWarning && !noStock && !emptyPhoto && s.recognition && (crowded ? "把叠在一起的零件摊开再拍，会更好认。"
    : s.recognition.detections.length < 9 ? "可以再加一些零件一起拍。" : undefined);
  const loading = !recs && !noStock;
  const emptyMessage = emptyPhoto ? "这张照片没有认出零件" : noStock ? "还没有可用的零件"
    : !hasRecommendations ? "暂时没有可推荐的图纸" : undefined;
  return <div data-testid="result-list">
    <div className="rv-result-stock">
      <p data-testid="summary">可用 <strong>{available}</strong> 块</p>
      <button className="rv-organize" onClick={() => setState({ screen: "inventory" }, "forward", pending ? "inventory-pending" : undefined)} data-testid="organize-inventory">
        整理零件 · 待确认 {pending} 块 <Icon name="chevron-right" size={18} />
      </button>
    </div>
    {photoAdvice && <p className="rv-photo-advice" data-testid={crowded ? "crowded-hint" : "few-parts"}>{photoAdvice}</p>}
    {hasRecommendations && <RecommendationGroups recs={recs} showRecovery={false} />}
    {loading && <p className="rv-loading">正在匹配图纸…</p>}
    {!loading && (emptyMessage || !recs?.ready.length) && <RecommendationRecovery
      title={emptyMessage} testId={hasRecommendations ? "stock-actions" : "no-plans"} />}
  </div>;
}

export function Results() {
  const s = useApp();
  const { recs } = useRecommendations();
  const quality = photoQualityAdvice(s.recognition, s.photoSize);
  const photos = s.recognition?.photos;
  const demoNote = photos?.some(photo => photo.demoSource === "upload") ? demoPhotoNotice
    : !isMock() && (photos?.some(photo => photo.demoSource === "sample") || s.recognition?.version === "mock")
      ? "这份库存含有上次演示的零件" : undefined;
  return <main className="screen rv-screen rv-results">
    <TopBar title="识别结果" onBack={() => setState({ screen: "home" }, "back")} right={s.target && <button className="rv-icon-btn" aria-label="我的零件" onClick={() => setState({ screen: "inventory" })}><Icon name="inventory" size={22} /></button>} />
    {demoNote && <p className="demo-photo-note">{demoNote}</p>}
    {quality && <aside className="rv-quality" aria-label="照片质量">
      <p data-testid="photo-quality">{quality}</p>
      <BrickButton variant="secondary" data-testid="quality-retake" onClick={() => setState({ screen: "photo-guide", photoMode: "replace-latest" })}>
        <Icon name="camera" size={18} />重拍一张
      </BrickButton>
    </aside>}
    {s.target ? (recs ? <WithTarget key={s.target.category + (s.target.planId ?? "")} target={s.target} recs={recs} /> : <p className="rv-loading">正在匹配图纸…</p>)
      : <BrowseResults recs={recs} qualityWarning={Boolean(quality)} />}
  </main>;
}
