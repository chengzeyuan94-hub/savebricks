import { useEffect, useMemo, useRef, useState } from "react";
import { describe } from "../catalog";
import { renderPlacements } from "../engine";
import { setState, useApp, type ActivePlan } from "../state";
import { PartThumb } from "../three/Thumb";
import { Viewer3D } from "../three/Viewer3D";
import { cropAround, Photo, Sheet, TopBar } from "../ui";

interface StepGroup {
  part: string;
  colour: number;
  count: number;
  dets: (string | null)[];
  owned: number;
}

export function Build() {
  const s = useApp();
  const plan = s.plan!;
  const { model, match } = plan;
  const step = Math.min(plan.step, model.steps.length - 1);
  const total = model.steps.length;
  const [find, setFind] = useState<StepGroup | null>(null);

  // keep the screen on while building (where supported)
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => (lock = l), () => undefined);
    return () => void lock?.release().catch(() => undefined);
  }, []);

  const all = useMemo(() => renderPlacements(model, match.assignment, match.assigned), [model, match]);
  const { visible, highlight } = useMemo(() => {
    let n = 0;
    for (let i = 0; i < step; i++) n += model.steps[i].length;
    const k = model.steps[step].length;
    return { visible: all.slice(0, n + k), highlight: Array.from({ length: k }, (_, i) => n + i) };
  }, [all, model, step]);

  const groups = useMemo(() => {
    const m = new Map<string, StepGroup>();
    model.steps[step].forEach((p, pi) => {
      const colour = match.assignment[step][pi];
      const k = `${p.part}|${colour}`;
      const g = m.get(k) ?? { part: p.part, colour, count: 0, dets: [], owned: 0 };
      g.count++;
      g.dets.push(plan.detFor[step]?.[pi] ?? null);
      if (match.assigned[step]?.[pi]) g.owned++;
      m.set(k, g);
    });
    return [...m.values()];
  }, [model, match, plan.detFor, step]);

  const go = (d: number) => {
    const next = step + d;
    if (next < 0) return;
    if (next >= total) {
      setState({ screen: "done" });
      return;
    }
    setState((st) => ({ plan: { ...(st.plan as ActivePlan), step: next } }));
  };

  // swipe (outside the 3D view, which uses drags for rotation)
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".viewer, button")) return;
    touch.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: React.PointerEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
  };

  return (
    <div className="screen build" onPointerDown={onDown} onPointerUp={onUp}>
      <TopBar title={plan.name ?? model.name} onBack={() => setState({ screen: "detail", selected: { key: plan.key, model, match, name: plan.name, label: plan.label } })} />
      <div className="progress" data-testid="progress">
        <div className="progress-text">
          第 <b>{step + 1}</b> 步 / 共 {total} 步
        </div>
        <div className="progress-bar">
          <i style={{ width: `${((step + 1) / total) * 100}%` }} />
        </div>
      </div>
      <div className="step-parts" data-testid="step-parts">
        <span className="step-parts-label">这一步要：</span>
        {groups.map((g) => (
          <button key={g.part + g.colour} className={`step-part ${g.owned < g.count ? "lacking" : ""}`} onClick={() => setFind(g)} data-testid="step-part" title="在照片上找">
            <PartThumb part={g.part} colour={g.colour} size={52} />
            <span className="step-part-n">×{g.count}</span>
            <span className="step-part-name">{describe(g.part, g.colour)}</span>
          </button>
        ))}
      </div>
      <div className="build-view">
        <Viewer3D placements={visible} highlight={highlight} frame={all} autoCamera testId="build-viewer" />
        <span className="view-hint">点上面的零件，在照片上找它</span>
      </div>
      <div className="bottom-bar two">
        <button className="btn secondary big" onClick={() => go(-1)} disabled={step === 0} data-testid="prev-step">
          ‹ 上一步
        </button>
        <button className="btn primary big" onClick={() => go(1)} data-testid="next-step">
          {step === total - 1 ? "拼好了！" : "下一步 ›"}
        </button>
      </div>
      {find && <PhotoFind group={find} onClose={() => setFind(null)} />}
    </div>
  );
}

function PhotoFind({ group, onClose }: { group: StepGroup; onClose: () => void }) {
  const s = useApp();
  const rec = s.recognition;
  const ids = group.dets.filter((d): d is string => !!d);
  const unmarked = group.count - ids.length;
  const notOwned = group.count - group.owned;
  return (
    <Sheet title={`找 ${describe(group.part, group.colour, group.count)}`} onClose={onClose} testId="photo-find">
      <div className="find-head">
        <PartThumb part={group.part} colour={group.colour} size={72} />
        <p>
          {ids.length > 0 ? (ids.length > 1 ? `照片上圈出了 ${ids.length} 块` : "照片上圈出来的就是它") : "照片上没标，请自己找一找"}
        </p>
      </div>
      {rec && ids.length > 0 && (
        <>
          <Photo rec={rec} ids={ids} highlight={new Set(ids)} circle={ids} crop={cropAround(rec, ids, 3, 1.4)} className="find-zoom" testId="find-zoom" />
          <Photo rec={rec} ids={ids} highlight={new Set(ids)} circle={ids} className="find-full" />
        </>
      )}
      {unmarked > 0 && ids.length > 0 && (
        <p className="hint" data-testid="find-unmarked">
          还有 {unmarked} 块照片上没标，请自己找一找
        </p>
      )}
      {notOwned > 0 && <p className="hint warn">你的零件里没有认出这块，可以用颜色或形状差不多的代替</p>}
      {ids.length === 0 && <p className="hint" data-testid="find-unmarked">可能是你手动加的，或者换了颜色。在零件堆里找一找吧！</p>}
      <button className="btn primary big wide" onClick={onClose}>
        找到了
      </button>
    </Sheet>
  );
}
