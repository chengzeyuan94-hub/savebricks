import { useMemo } from "react";
import { bom, pieceCount, renderPlacements } from "../engine";
import { assignDetections, getState, setState, useApp } from "../state";
import { Viewer3D } from "../three/Viewer3D";
import { Footer, PartLabel, Stars, TopBar } from "../ui";

export function Detail() {
  const s = useApp();
  const sel = s.selected!;
  const { model, match } = sel;
  const placements = useMemo(() => renderPlacements(model, match.assignment, match.assigned), [model, match]);
  const list = useMemo(() => bom(model, match), [model, match]);
  const missing = match.missingCount;

  const start = () => {
    const st = getState();
    const detFor = assignDetections(st, model, match);
    setState({ plan: { key: sel.key, name: sel.name, label: sel.label, model, match, detFor, step: 0 }, screen: "build" });
  };

  return (
    <div className="screen detail">
      <TopBar title={sel.name ?? model.name} onBack={() => setState({ screen: "plans" })} />
      <div className="detail-layout">
        <div className="detail-view">
          <Viewer3D placements={placements} testId="detail-viewer" />
          <p className="muted small center">用手指转一转、捏一捏放大{missing ? "；半透明的是还缺的零件" : ""}</p>
        </div>
        <div className="detail-info">
          {sel.label && <p className="detail-label">按你的零件生成 · {sel.label}</p>}
          <p className="detail-meta">
            {pieceCount(model)} 块 · {model.steps.length} 步 · 难度 <Stars n={model.difficulty ?? 1} />
          </p>
          {match.exactColourShare < 1 && match.assigned.flat().some(Boolean) && <p className="hint">颜色会和原设计不一样，已经换成你有的颜色</p>}
          <h2>需要的零件</h2>
          <ul className="bom" data-testid="bom">
            {list.map((b) => (
              <li key={b.part + "|" + b.colour} className={b.missing ? "miss" : "have"}>
                <PartLabel part={b.part} colour={b.colour} count={b.count} size={44} />
                <span className="bom-state">{b.missing ? `缺 ${b.missing}` : "✓"}</span>
              </li>
            ))}
          </ul>
          <Footer />
        </div>
      </div>
      <div className="bottom-bar">
        <button className={`btn big ${missing ? "warn-btn" : "primary"}`} onClick={start} data-testid="start-build">
          {missing ? `缺 ${missing} 件，仍要开始` : "开始搭建"}
        </button>
      </div>
    </div>
  );
}
