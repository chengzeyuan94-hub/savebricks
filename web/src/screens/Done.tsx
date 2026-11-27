import { useMemo, useState } from "react";
import { renderPlacements } from "../engine";
import { setState, useApp } from "../state";
import { Viewer3D } from "../three/Viewer3D";
import type { InventoryItem } from "../types";
import { Footer } from "../ui";

export function Done() {
  const s = useApp();
  const plan = s.plan!;
  const all = useMemo(() => renderPlacements(plan.model, plan.match.assignment), [plan]);
  const [again, setAgain] = useState(false);

  const deduct = () => {
    setState((st) => {
      const p = st.plan!;
      const dets: string[] = [];
      const added: InventoryItem[] = [];
      p.model.steps.forEach((step, si) =>
        step.forEach((pl, pi) => {
          if (!p.match.assigned[si]?.[pi]) return;
          const d = p.detFor[si]?.[pi];
          if (d) dets.push(d);
          else added.push({ part: pl.part, colour: p.match.assignment[si][pi], count: 1 });
        }),
      );
      return { consumedDetections: [...st.consumedDetections, ...dets], consumedAdded: [...st.consumedAdded, ...added], plan: undefined, selected: undefined, screen: "plans" };
    });
  };
  const keep = () => setState({ plan: undefined, selected: undefined, screen: "plans" });

  return (
    <div className="screen done" data-testid="finish">
      <div className="confetti" aria-hidden>
        {Array.from({ length: 24 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 8) * 0.25}s`, background: ["#ffcf33", "#e3242b", "#1e73e8", "#2bb24c", "#ff8c1a"][i % 5] }} />
        ))}
      </div>
      <h1 className="done-title">🎉 拼好了！</h1>
      <p className="done-name">{plan.name ?? plan.model.name}</p>
      <div className="done-view">
        <Viewer3D placements={all} autoRotate testId="done-viewer" />
      </div>
      {!again ? (
        <div className="done-actions">
          <button className="btn primary big" onClick={() => setAgain(true)} data-testid="again">
            再拼一个
          </button>
          <button className="btn ghost" onClick={() => setState({ screen: "home" })}>
            回到首页
          </button>
        </div>
      ) : (
        <div className="done-actions" data-testid="again-options">
          <button className="btn primary big" onClick={deduct} data-testid="again-deduct">
            扣掉刚用的零件
            <small>这个模型留着，用剩下的零件再拼</small>
          </button>
          <button className="btn secondary big" onClick={keep} data-testid="again-keep">
            拆掉重来（不扣）
            <small>零件都还在，换一个方案</small>
          </button>
        </div>
      )}
      <Footer />
    </div>
  );
}
