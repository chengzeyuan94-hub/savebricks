import { useMemo, useState } from "react";
import { worldShape } from "@core/geometry";
import { refreshRejectedPlan, reviewedFinderPieces } from "../build-rematch";
import { catalog, colourHex, colourName, partName } from "../catalog";
import { bom, hasAssignedColourChange, pieceCount, renderPlacements } from "../engine";
import { assignDetections, getState, inventory, setState, useApp } from "../state";
import { BrickCard, BrickButton } from "../design/Bricks";
import { AlternateColour } from "../design/AlternateColour";
import { assignedFixedMissing, matchInventory } from "../recommend";
import { Icon } from "../design/UI";
import { PartThumb } from "../three/Thumb";
import { Viewer3D } from "../three/LazyViewer";
import type { Model } from "../types";
import { Stars, TopBar } from "../ui";
import "./build-views.css";

/** Rear elevation. Looking at maxZ from outside, increasing grid X runs towards the left. */
function MagnetDiagram({ model }: { model: Model }) {
  const magnet = model.magnet;
  if (magnet?.face !== "maxZ") return null;
  const entries = model.steps.flat().flatMap(p => {
    const def = catalog().partById.get(p.part);
    if (!def) return [];
    return [{ p, shape: worldShape(def, p) }];
  });
  const cells = entries.flatMap(({ shape }) => shape.occupied);
  if (!cells.length) return null;
  const maxZ = Math.max(...cells.map(([, z]) => z));
  const minX = Math.min(...cells.map(([x]) => x));
  const right = Math.max(...cells.map(([x]) => x)) + 1;
  const top = Math.max(...entries.map(({ p, shape }) => p.layer + shape.h));
  const face = entries.flatMap(({ p, shape }) => {
    const xs = shape.occupied.filter(([, z]) => z === maxZ).map(([x]) => x);
    if (!xs.length) return [];
    const start = Math.min(...xs), end = Math.max(...xs) + 1;
    return [{ x: (right - end) * 10, y: (top - p.layer - shape.h) * 4, w: (end - start) * 10, h: shape.h * 4, colour: p.colour }];
  });
  return <svg className="rear-elevation" role="img" aria-label="背墙外侧，蓝色虚线标出磁铁粘贴区域" viewBox={`-3 -3 ${(right - minX) * 10 + 6} ${top * 4 + 6}`}>
    {face.map((part, index) => <rect key={index} x={part.x} y={part.y} width={part.w} height={part.h} rx=".5" fill={part.colour === "any" ? "#e0d8c3" : colourHex(part.colour)} stroke="#504c51" strokeWidth=".55" />)}
    <rect x={(right - magnet.x - magnet.widthStuds) * 10 + .7} y={(top - magnet.layer - magnet.heightPlates) * 4 + .7} width={magnet.widthStuds * 10 - 1.4} height={magnet.heightPlates * 4 - 1.4} rx=".7" fill="#93daff" fillOpacity=".76" stroke="#155488" strokeWidth="1.7" strokeDasharray="3 2" />
  </svg>;
}

export function Detail() {
  const s = useApp();
  const selected = useMemo(() => {
    const choice = s.selected!;
    const reviewed = reviewedFinderPieces(s);
    if (!reviewed.size) return choice;
    if ("detFor" in choice && s.plan?.key === choice.key && !s.plan.workId) return refreshRejectedPlan(s, s.plan, reviewed);
    return { ...choice, match: matchInventory(choice.model, inventory(s)) };
  }, [s]);
  const { model, match } = selected;
  const fixedMissing = useMemo(() => assignedFixedMissing(model, match), [model, match]);
  const changed = useMemo(() => hasAssignedColourChange(model, match), [model, match]);
  const [mine, setMine] = useState(false);
  const placements = useMemo(() => renderPlacements(model, mine ? match.assignment : undefined), [model, match, mine]);
  const list = useMemo(() => bom(model, match), [model, match]);
  const missing = match.missingCount;
  const start = () => {
    const active = getState().plan;
    if (active && !active.workId && active.key === selected.key && "detFor" in selected) {
      setState({ screen: "build" });
      return;
    }
    const detFor = assignDetections(getState(), model, match);
    setState({ plan: { ...selected, detFor, step: 0 }, screen: "build" });
  };
  const cavity = model.cavityCm;
  const foot = model.figureFootprintCm;
  return <main className="screen kit-detail">
    <TopBar title="图纸详情" onBack={() => setState({ screen: s.detailReturn ?? "plans" }, "back")} />
    <div className="kit-detail-layout">
      <BrickCard className="kit-model-card">
        <div className="kit-model-window">
          <Viewer3D placements={placements} testId="detail-viewer" />
          <span className="kit-rotate"><Icon name="rotate-gesture" size={19} />拖动旋转</span>
        </div>
        <div className="kit-heading">
          <h2>{selected.name ?? model.name}</h2>
          <div className="kit-tags"><span>{pieceCount(model)} 块</span><span>{model.steps.length} 步</span><Stars n={model.difficulty ?? 1} /></div>
          {selected.label && <small>{selected.label}</small>}
        </div>
        {fixedMissing.length > 0 && <div className="kit-alternate-colour"><AlternateColour fixedMissing={fixedMissing} badgeClass="brick-status-text" /></div>}
        {changed && <BrickButton variant="secondary" className="kit-colour-toggle" aria-pressed={mine} onClick={() => setMine(!mine)}>
          <Icon name="palette" size={20} />{mine ? "看图纸原色" : "用我的颜色看看"}
        </BrickButton>}
        {mine && changed && <small role="status" className="kit-preview-note">部分零件已换成你手上的颜色</small>}
      </BrickCard>
      <div className="kit-specs">
        {(model.figures || foot || model.figureFit || cavity || model.cavityNote) && <BrickCard className="kit-size">
          <Icon name={cavity ? "storage-box" : "brick"} size={24} />
          <div>{model.figures && <strong>适合 {model.figures} 个玩偶</strong>}
            {foot && <p>底面不超过 {foot.width} × {foot.depth} 厘米{model.figureClearanceCm != null && `，高不超过 ${model.figureClearanceCm} 厘米`}</p>}
            {cavity && <><strong>收纳盒内腔</strong><p>{cavity.width} × {cavity.depth} 厘米 · 高 {cavity.height} 厘米</p></>}
            {!foot && model.figureFit && <p>{model.figureFit}</p>}
            {model.cavityNote && <small>{model.cavityNote}</small>}
            {model.loadNote && <small className="kit-trial">{model.loadVerification ?? "承重待实物验证"}</small>}
            {model.loadNote && <p>{model.loadNote}</p>}
            {model["待实物试拼"] && <small className="kit-trial">待实物试拼</small>}
          </div>
        </BrickCard>}
        {(model.magnetLocation || model.magnet) && <BrickCard className="kit-magnet">
          {model.magnet?.face === "maxZ" && <div className="kit-magnet-thumb"><MagnetDiagram model={model} /></div>}
          <div><h3>{model.magnet?.face === "maxZ" ? "磁铁贴在背墙外侧" : "磁铁位置"}</h3>{model.magnetLocation && <p>{model.magnetLocation}</p>}
            <small>{model.magnet?.suggestion && <>{model.magnet.suggestion.split("，")[0]} · </>}规格待验证</small>
          </div>
        </BrickCard>}
        <BrickCard className="kit-bom"><h3>需要的零件</h3>
          <ul data-testid="bom">{list.map(b => <li key={b.part + "|" + b.colour}>
            <PartThumb part={b.part} colour={b.colour} size={48} />
            <strong>×{b.count}</strong><span>{partName(b.part)}</span><small>{colourName(b.colour)}</small>
            {b.missing > 0 && <em>缺 {b.missing}</em>}
          </li>)}</ul>
        </BrickCard>
      </div>
    </div>
    <div className="kit-fixed">
      {missing > 0 && <p>还差 {missing} 块，可以先拼前面的步骤</p>}
      <BrickButton variant="next" onClick={start} data-testid="start-build"><Icon name="play" />开始搭建</BrickButton>
    </div>
  </main>;
}
