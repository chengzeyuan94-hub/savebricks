import { targetView, rememberTarget, restoredScroll } from "../browser-history";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BrickCard, StatusBadge } from "../design/Bricks";
import { Icon } from "../design/UI";
import { loadLibrary, pieceCount, recommend, type Plan } from "../engine";
import { inventory, useApp } from "../state";
import { LibraryThumb } from "../three/Thumb";
import type { Model, TargetChoice } from "../types";
import { Sheet, Stars, TopBar } from "../ui";
import "./entry-views.css";

type Category = TargetChoice["category"];
type Family = { key: string; variants: Model[] };
const categories = { toy: "小玩意", base: "冰箱贴底座", box: "收纳盒" } as const;
const boxGroups: Record<string, string> = { small: "小 · 首饰盒", medium: "中 · 小物盒", large: "大 · 笔筒" };
const baseGroups = ["1 人仔", "2–3 人仔"];

function groupOf(model: Model, category: Category) {
  if (category === "box") return boxGroups[model.size ?? ""] ?? "其他收纳盒";
  if (category === "base") {
    if (model.figures === 1) return baseGroups[0];
    if (model.figures === 2 || model.figures === 3) return baseGroups[1];
    return "其他底座";
  }
  return model.theme || "其他小玩意";
}

function StockBadge({ plan }: { plan?: Plan }) {
  if (!plan) return null;
  const tone = plan.colourStatus ?? (plan.match.buildable ? "ready" : "missing");
  return <StatusBadge tone={tone} className="entry-stock-badge">{tone === "ready" ? "能拼！"
    : tone === "alternate" ? "换个颜色也能拼" : `差 ${plan.match.missingCount} 块`}</StatusBadge>;
}

export function Target({ category: initial, onBack, onSelect }: {
  category: Category;
  onBack: () => void;
  onSelect: (target: TargetChoice) => void;
}) {
  const [category, setCategory] = useState(() => targetView()?.category ?? initial);
  const [filter, setFilter] = useState(() => targetView()?.filter ?? "");
  const restoreY = useRef(restoredScroll("target"));
  const [models, setModels] = useState<Model[] | null>(null);
  const [expanded, setExpanded] = useState<Family | null>(null);

  useEffect(() => {
    let live = true;
    loadLibrary().then(({ models: list }) => { if (live) setModels(list); });
    return () => { live = false; };
  }, []);

  const { families, groups } = useMemo(() => {
    const byFamily = new Map<string, Family>();
    const present = new Set<string>();
    for (const model of models ?? []) {
      const kind = model.category === "box" || model.category === "base" ? model.category : "toy";
      if (kind !== category) continue;
      const key = model.family || model.id;
      const family = byFamily.get(key) || { key, variants: [] };
      family.variants.push(model);
      byFamily.set(key, family);
      present.add(groupOf(model, category));
    }
    const ordered = category === "box" ? Object.values(boxGroups) : category === "base" ? baseGroups : [];
    return {
      families: [...byFamily.values()],
      groups: [...new Set([...ordered.filter(label => present.has(label)), ...present])],
    };
  }, [models, category]);

  useLayoutEffect(() => {
    if (models && restoreY.current > 0) {
      window.scrollTo(0, restoreY.current);
      restoreY.current = 0;
    }
  }, [models]);
  useEffect(() => { rememberTarget({ category, filter }); }, [category, filter]);

  const state = useApp();
  const matches = useMemo(() => {
    if (!state.reuseInventory || !models) return;
    const plans = recommend(inventory(state), { models, families: [] }).all;
    return new Map(plans.map(plan => [plan.model.id, plan]));
  }, [state.reuseInventory, state.recognition, state.added, state.edits, state.consumedAdded, state.consumedDetections, models]);
  const active = groups.includes(filter) ? filter : groups[0];
  const choose = (model: Model) => onSelect({ category, planId: model.id });

  return (
    <main className="screen entry-screen entry-target" data-testid="target">
      <TopBar title="想拼什么？" onBack={onBack} />
      <div className="entry-categories" aria-label="图纸类别">
        {(Object.keys(categories) as Category[]).map(key => (
          <button key={key} aria-pressed={category === key} data-testid={`category-${key}`}
            onClick={() => { setCategory(key); setFilter(""); }}>{categories[key]}</button>
        ))}
      </div>
      <button className="entry-any" onClick={() => onSelect({ category })} data-testid="target-any">
        <Icon name={category === "box" ? "storage-any" : category === "base" ? "magnet" : "duck"} size={34} />
        任意一个{categories[category]}都行 <Icon name="chevron-right" size={18} />
      </button>
      {groups.length > 0 && (
        <div className="entry-groups" data-category={category} aria-label={category === "toy" ? "按主题选" : category === "box" ? "按大小选" : "按人数选"}>
          {groups.map(group => (
            <button key={group} aria-pressed={active === group} onClick={() => setFilter(group)}>{group}</button>
          ))}
        </div>
      )}
      <div className="entry-target-grid" aria-label={active}>
        {families.map(family => {
          const variants = family.variants.filter(model => groupOf(model, category) === active);
          const [model] = variants;
          if (!model) return null;
          const n = variants.length;
          const variantsLabel = category === "toy" ? `${n} 个款式` : `${n} 种尺寸`;
          return (
            <BrickCard as="button" className="entry-model-card" key={family.key} onClick={() => n === 1 ? choose(model) : setExpanded({ key: family.key, variants })}
              data-testid="target-card" data-model={model.id} data-family={family.key}>
              <span className="entry-model-photo"><LibraryThumb model={model} size={144} /></span>
              <strong>{model.name}</strong>
              <span className="entry-model-meta"><span className="entry-count"><Icon name="brick" size={18} />{pieceCount(model)} 块</span>{model.difficulty != null && <Stars n={model.difficulty} />}</span>
              <StockBadge plan={matches?.get(model.id)} />
              {n > 1 && <span className="entry-variants">{variantsLabel} <Icon name="chevron-right" size={14} /></span>}
            </BrickCard>
          );
        })}
      </div>
      {!models && <p role="status">正在打开图纸…</p>}
      {models && groups.length === 0 && <p className="muted">这个类别的图纸还没有准备好。</p>}
      {expanded && (
        <Sheet title={category === "toy" ? "选择款式" : "选择尺寸"} onClose={() => setExpanded(null)} testId="target-variants">{exit => (
          <div className="entry-variant-list">
            {expanded.variants.map(model => (
              <BrickCard as="button" key={model.id} onClick={() => exit(() => { setExpanded(null); choose(model); })} data-testid="target-variant" data-model={model.id}>
                <span className="entry-variant-preview"><LibraryThumb model={model} size={74} /></span>
                <span><strong>{model.name}</strong>
                  {model.variantLabel && model.variantLabel !== model.name && <small>{model.variantLabel}</small>}
                  <small>{pieceCount(model)} 块 {model.difficulty && <Stars n={model.difficulty} />}</small>
                </span>
                <StockBadge plan={matches?.get(model.id)} />
                <Icon name="chevron-right" size={20} />
              </BrickCard>
            ))}
          </div>
        )}</Sheet>
      )}
    </main>
  );
}
