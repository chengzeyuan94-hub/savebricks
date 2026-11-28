import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { refreshRejectedPlan, rejectFoundBrick } from "../build-rematch";
import { describe } from "../catalog";
import { BrickButton, BrickCard, BrickProgress } from "../design/Bricks";
import { Icon } from "../design/UI";
import { renderPlacements } from "../engine";
import { finishBuild, getState, setState, useApp } from "../state";
import { PartThumb } from "../three/Thumb";
import { Viewer3D } from "../three/LazyViewer";
import { Sheet } from "../ui";
import { FocusPhoto } from "./FocusPhoto";
import "./build-views.css";

interface StepGroup {
  part: string;
  colour: number;
  count: number;
  dets: string[];
  slots: number[];
  owned: number;
}

export function Build() {
  const state = useApp();
  const plan = useMemo(() => refreshRejectedPlan(state, state.plan!), [state]);
  useLayoutEffect(() => {
    if (plan !== state.plan && getState().plan === state.plan) setState({ plan, selected: plan });
  }, [plan, state.plan]);
  const { model, match } = plan;
  const total = model.steps.length;
  const step = Math.min(plan.step, total - 1);
  const [direction, setDirection] = useState<"forward" | "back">();
  const [find, setFind] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let generation = 0;
    let lock: WakeLockSentinel | undefined;
    const sync = () => {
      const current = ++generation;
      if (document.visibilityState !== "visible" || !active) {
        void lock?.release().catch(() => {});
        lock = undefined;
      } else if (!lock || lock.released) {
        void navigator.wakeLock?.request("screen").then(result => {
          if (current === generation && active) lock = result;
          else void result.release().catch(() => {});
        }).catch(() => {});
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", sync);
      sync();
    };
  }, []);

  const all = useMemo(() => renderPlacements(model, match.assignment, match.assigned), [model, match]);
  const { visible, highlight } = useMemo(() => {
    const previous = model.steps.slice(0, step).reduce((sum, row) => sum + row.length, 0);
    const count = model.steps[step].length;
    return {
      visible: all.slice(0, previous + count).map((p, i) => i < previous ? { ...p, ghost: true } : p),
      highlight: Array.from({ length: count }, (_, i) => previous + i),
    };
  }, [all, model, step]);

  const groups = useMemo(() => {
    const grouped = new Map<string, StepGroup>();
    model.steps[step].forEach((p, i) => {
      const colour = match.assignment[step][i];
      const key = p.part + "|" + colour;
      const group = grouped.get(key) ?? { part: p.part, colour, count: 0, dets: [], slots: [], owned: 0 };
      group.slots.push(i);
      group.count++;
      const id = plan.detFor[step]?.[i];
      if (id) group.dets.push(id);
      if (match.assigned[step]?.[i]) group.owned++;
      grouped.set(key, group);
    });
    return [...grouped.values()];
  }, [model, match, plan.detFor, step]);
  const foundGroup = find === null ? undefined : groups.find(group => group.slots.includes(find));

  function reject(id: string) {
    const live = getState();
    if (live.screen !== "build" || live.plan !== plan) return;
    const next = rejectFoundBrick(live, id);
    if (!next?.plan) return;
    const slot = plan.detFor[step].indexOf(id);
    const row = next.plan.detFor[step];
    const otherSlot = row.findIndex((entry, i) => entry && model.steps[step][i].part === model.steps[step][slot].part);
    const nextSlot = row[slot] || otherSlot < 0 ? slot : otherSlot;
    setFind(nextSlot);
    setState(next);
    return row[nextSlot];
  }

  const go = useCallback((delta: number) => {
    const next = step + delta;
    if (next < 0) return;
    if (next >= total) finishBuild();
    else {
      setDirection(delta > 0 ? "forward" : "back");
      setState({ plan: { ...plan, step: next } });
    }
  }, [plan, step, total]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (find !== null || event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if ((event.target as Element)?.closest?.("input, textarea, select, [contenteditable=true], dialog, [role=dialog]")) return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      go(event.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [find, go]);

  const touch = useRef<{ x: number; y: number; id: number } | null>(null);
  const onDown = (event: React.PointerEvent) => {
    touch.current = null;
    const target = event.target as Element;
    if (!event.isPrimary || target.closest(".kit-parts-scroll, .viewer, button, dialog, [role=dialog]")) return;
    for (let node: Element | null = target; node && node !== event.currentTarget; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth && /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowX)) return;
    }
    touch.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const onUp = (event: React.PointerEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5) go(dx < 0 ? 1 : -1);
  };
  return <main className="screen kit-build" data-direction={direction} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { touch.current = null; }}>
    <header className="kit-build-head">
      <button className="kit-back" aria-label="返回图纸详情" data-testid="back" onClick={() => setState({ screen: "detail", selected: plan }, "back")}><Icon name="back" /></button>
      <div className="kit-step-progress" data-testid="progress">
        <strong key={step}>第 {step + 1} 步 / 共 {total} 步</strong>
        <BrickProgress value={step + 1} max={total} />
      </div>
    </header>
    <section className="kit-build-window" aria-label="本步搭建模型">
      <Viewer3D placements={visible} highlight={highlight} frame={all} autoCamera resettable paused={!!foundGroup} testId="build-viewer" />
      <span className="kit-rotate"><Icon name="rotate-gesture" size={19} />拖动旋转</span>
    </section>
    <section className="kit-step-materials" data-testid="step-parts">
      <h2>这一步要用</h2>
      <div key={step} className="kit-parts-scroll">{groups.map(group =>
        <BrickCard as="button" className="kit-step-part" key={group.part + "|" + group.colour}
          aria-label={`在照片上找${describe(group.part, group.colour)}，共 ${group.count} 块`} onClick={() => setFind(group.slots[0])} data-testid="step-part">
          <PartThumb part={group.part} colour={group.colour} size={58} />
          <span><strong>×{group.count}</strong><small>{describe(group.part, group.colour)}</small></span>
          <span className="kit-find-tag" aria-hidden="true"><Icon name="search" size={18} />在哪？</span>
          {group.owned < group.count && <em>缺 {group.count - group.owned}</em>}
        </BrickCard>)}</div>
    </section>
    <div className="kit-build-actions">
      <BrickButton variant="secondary" onClick={() => go(-1)} disabled={step === 0} data-testid="prev-step"><Icon name="back" />上一步</BrickButton>
      <BrickButton variant="next" onClick={() => go(1)} data-testid="next-step">{step === total - 1 ? "拼好了！" : "下一步"}<Icon name={step === total - 1 ? "check" : "next"} /></BrickButton>
    </div>
    {foundGroup && <PhotoFind group={foundGroup} onReject={reject} onClose={() => setFind(null)} />}
  </main>;
}

function PhotoFind({ group, onReject, onClose }: { group: StepGroup; onReject: (id: string) => string | null | undefined; onClose: () => void }) {
  const rec = useApp().recognition;
  const [selectedId, setSelectedId] = useState<string | null>();
  const photos = new Map<string, string[]>();
  const wanted = new Set(group.dets);
  for (const d of rec?.detections ?? []) {
    if (!wanted.has(d.id)) continue;
    const key = d.photoId ?? "original";
    const ids = photos.get(key) ?? [];
    ids.push(d.id);
    photos.set(key, ids);
  }
  const sources = [...photos].map(([id, ids], i) => ({
    id, ids, number: (rec?.photos?.findIndex(photo => photo.id === id) ?? i) + 1,
  }));
  const source = sources.find(photo => selectedId && photo.ids.includes(selectedId)) ?? sources[0];
  const ids = source?.ids ?? [];
  const unmarked = group.owned - sources.reduce((sum, photo) => sum + photo.ids.length, 0);
  const active = selectedId && ids.includes(selectedId) ? selectedId : ids[0];
  return <div className="kit-find">
    <Sheet title="在照片上找零件" onClose={onClose} testId="photo-find">{exit => <>
      <div className="kit-find-title"><PartThumb part={group.part} colour={group.colour} size={54} /><strong>{describe(group.part, group.colour)} · 找 {group.count} 块</strong></div>
      {sources.length > 1 && <div className="kit-find-photos">{sources.map(photo => <button key={photo.id} aria-pressed={photo === source} onClick={() => setSelectedId(photo.ids[0])}>照片 {photo.number}</button>)}</div>}
      {ids.length > 1 && <div className="kit-find-photos" aria-label="选择要找的零件">{ids.map((id, i) =>
        <button key={id} aria-pressed={active === id} onClick={() => setSelectedId(id)}>第 {i + 1} 块</button>)}</div>}
      {rec && active && <FocusPhoto key={active} rec={rec} active={active} />}
      {unmarked > 0 && <p className="kit-find-note" data-testid="find-unmarked">{ids.length > 0 ? `还有 ${unmarked} 块照片上没标，请自己找一找` : "照片上没标，请自己找一找"}</p>}
      {group.owned < group.count && <p className="kit-find-note" role="status" data-testid="find-shortage">还缺 {group.count - group.owned} 块，可以先看看下一步。</p>}
      <div className="kit-find-actions">
        <BrickButton variant="next" onClick={() => exit(onClose)}><Icon name={group.owned ? "check" : "back"} />{group.owned ? "找到了" : "返回这一步"}</BrickButton>
        <div className="kit-find-alternatives">
          <button className="btn ghost" onClick={() => exit(() => { onClose(); setState({ screen: "photo-guide", photoMode: "retake" }); })}><Icon name="camera" size={20} />对不上？重拍一张</button>
          {active && <button className="btn ghost" data-testid="find-reject" onClick={() => setSelectedId(onReject(active))}>这不是积木</button>}
        </div>
      </div>
    </>}</Sheet>
  </div>;
}
