import { useMemo, useState } from "react";
import { BrickButton } from "../design/Bricks";
import { Icon } from "../design/UI";
import { hasAssignedColourChange, renderPlacements } from "../engine";
import { setState, useApp } from "../state";
import { Viewer3D } from "../three/LazyViewer";
import type { InventoryItem, TargetChoice } from "../types";
import cheerUrl from "../assets/mascot/cheer.svg";
import "./build-views.css";

export function Done() {
  const s = useApp();
  const plan = s.plan!;
  const changed = useMemo(() => hasAssignedColourChange(plan.model, plan.match), [plan]);
  const [mine, setMine] = useState(false);
  const all = useMemo(() => renderPlacements(plan.model, mine ? plan.match.assignment : undefined), [plan, mine]);
  const [again, setAgain] = useState(false);
  const index = s.works.findIndex(work => work.id === plan.workId);
  const alreadyDeducted = s.works[index]?.inventoryDeducted;
  const number = index < 0 ? s.works.length : s.works.length - index;
  const category: TargetChoice["category"] = plan.model.category === "base" || plan.model.category === "box" ? plan.model.category : "toy";

  const continueBuilding = (deduct: boolean) => {
    setState(st => {
      const current = st.plan;
      if (!current) return {};
      const dets: string[] = [];
      const added: InventoryItem[] = [];
      const work = st.works.find(w => w.id === current.workId);
      const shouldDeduct = deduct && work && !work.inventoryDeducted;
      if (shouldDeduct) current.model.steps.forEach((row, step) => {
        if (step < (current.stockStartStep ?? 0)) return;
        row.forEach((piece, i) => {
          if (!current.match.assigned[step]?.[i]) return;
          const id = current.detFor[step]?.[i];
          if (id) dets.push(id);
          else added.push({ part: piece.part, colour: current.match.assignment[step][i], count: 1 });
        });
      });
      return {
        works: shouldDeduct ? st.works.map(w => w === work ? { ...w, inventoryDeducted: true } : w) : st.works,
        consumedDetections: [...st.consumedDetections, ...dets],
        consumedAdded: [...st.consumedAdded, ...added],
        plan: undefined, selected: undefined, target: undefined, reuseInventory: false, screen: "plans",
      };
    });
  };
  return <main className="screen kit-finish" data-testid="finish">
    <div className="kit-finish-heading"><h1>拼好啦！</h1>
      {number > 0 && <span><Icon name="award" size={21} />第 {number} 个作品</span>}
    </div>
    <section className="kit-podium" aria-label="完成的模型">
      <div className="kit-paper-fall" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
      <Viewer3D placements={all} autoRotate testId="done-viewer" />
      <img src={cheerUrl} alt="" className="kit-cheer" />
    </section>
    <h2>{plan.name ?? plan.model.name}</h2>
    {changed && <BrickButton variant="secondary" className="kit-colour-toggle" aria-pressed={mine} onClick={() => setMine(!mine)}>
      <Icon name="palette" size={20} />{mine ? "看图纸原色" : "用我的颜色看看"}
    </BrickButton>}
    {mine && changed && <small role="status" className="kit-preview-note">部分零件已换成你手上的颜色</small>}
    {!again ? <div className="kit-finish-actions">
      <BrickButton variant="primary" onClick={() => setAgain(true)} data-testid="again"><Icon name="play" />再拼一个</BrickButton>
      <BrickButton variant="secondary" onClick={() => setState({ screen: "target", target: { category }, reuseInventory: true, plan: undefined, selected: undefined })}><Icon name="palette" size={20} />换个目标</BrickButton>
      <BrickButton variant="secondary" onClick={() => setState({ screen: "works" })}><Icon name="works" size={20} />查看我的作品</BrickButton>
    </div> : <section className="kit-again" data-testid="again-options">
      <h3>这件作品要留下吗？</h3>
      <BrickButton variant="primary" data-testid="again-deduct" disabled={alreadyDeducted} onClick={() => continueBuilding(true)}>{alreadyDeducted ? "这件作品的零件已扣除" : "扣掉刚用的零件"}</BrickButton>
      <BrickButton variant="secondary" data-testid="again-keep" onClick={() => continueBuilding(false)}>{alreadyDeducted ? "继续拼" : "拆掉重来（不扣）"}</BrickButton>
      <button className="btn ghost" onClick={() => setAgain(false)}>返回</button>
    </section>}
    <button className="btn ghost" onClick={() => setState({ screen: "home" }, "back")}><Icon name="home" size={18} />回到首页</button>
  </main>;
}
