import guidePieces from "../assets/illustrations/photo-guide.svg?url";
import wave from "../assets/mascot/wave.svg";
import duck from "../assets/illustrations/entry-duck.svg?url&no-inline";
import magnet from "../assets/illustrations/entry-magnet.svg?url&no-inline";
import holder from "../assets/illustrations/entry-holder.svg?url&no-inline";
import discover from "../assets/illustrations/entry-discover.svg?url&no-inline";
import { BrickButton, BrickCard } from "../design/Bricks";
import { Icon } from "../design/UI";
import { inventoryCounts, setState, useApp } from "../state";
import type { TargetChoice } from "../types";
import { Footer } from "../design/PageChrome";
import { SamplePhotos, usePhotoIntake } from "./PhotoGuide";
import "./entry-views.css";

export { startWithBlob } from "./PhotoGuide";

type HomeProps = {
  onPhoto: () => void;
  onTarget: (category: TargetChoice["category"]) => void;
  onReuse: () => void;
  onSettings: () => void;
  onSampleStart?: () => void;
};

const entries = [
  { category: "toy", label: "小玩意", image: duck },
  { category: "base", label: "冰箱贴底座", image: magnet },
  { category: "box", label: "收纳盒", image: holder },
  { category: null, label: "随便看看", image: discover },
] as const;

function HomeArt() {
  return (
    <div className="entry-hero-art" aria-hidden="true">
      <svg className="entry-brick-pile" viewBox="0 0 320 130" aria-hidden="true">
        <use href={`${guidePieces}#guide-tile`} transform="translate(76 101) rotate(-13) scale(.8)" fill="var(--brick-green)" />
        <use href={`${guidePieces}#guide-bar`} transform="translate(105 91) rotate(8) scale(1.12)" fill="var(--brick-red)" />
        <use href={`${guidePieces}#guide-rail`} transform="translate(181 101) rotate(-8) scale(1.28)" fill="var(--brick-blue)" />
        <use href={`${guidePieces}#guide-solo`} transform="translate(227 98) rotate(17)" fill="var(--brick-yellow)" />
      </svg>
      <img className="entry-hero-mascot" src={wave} alt="" />
    </div>
  );
}

export function Home({ onPhoto, onTarget, onReuse, onSettings, onSampleStart }: HomeProps) {
  const state = useApp();
  const { available, pending } = inventoryCounts(state);
  const { busy, error, choose } = usePhotoIntake(onSampleStart);
  return (
    <main className="screen entry-screen entry-home">
      <header className="entry-brand">
        <div><h1>拯救零碎积木</h1><span lang="en">Save_Brick</span></div>
        <button className="entry-icon-button" onClick={onSettings} aria-label="设置与隐私" data-testid="settings"><Icon name="settings" /></button>
      </header>
      <HomeArt />
      <BrickButton variant="primary" className="entry-camera" onClick={onPhoto} disabled={busy} data-testid="take-photo">
        <span className="entry-camera-studs" aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => <i key={i} />)}
        </span>
        <Icon name="camera" size={32} /> 拍一堆积木
      </BrickButton>
      <div className="entry-tiles">
        {entries.map(entry => (
          <BrickCard as="button" key={entry.label} disabled={busy} data-testid={`entry-${entry.category ?? "browse"}`} onClick={() => entry.category ? onTarget(entry.category) : onPhoto()}>
            <img src={entry.image} alt="" /><span>{entry.category === "base"
              ? <><span>冰箱贴</span><span>底座</span></> : entry.label}</span>
          </BrickCard>
        ))}
      </div>
      {available > 0 && (
        <BrickButton variant="yellow" className="entry-reuse" disabled={busy} onClick={onReuse} data-testid="last-inventory">
          <Icon name="parts-stack" /> 用上次的零件 <Icon name="chevron-right" size={20} />
        </BrickButton>
      )}
      <p className="entry-stock-counts">可用 {available} 块 · 待确认 {pending} 块</p>
      {state.plan && !state.plan.workId && <BrickButton variant="secondary" className="entry-resume" onClick={() => setState({ screen: "build" })} data-testid="resume-build">
        <Icon name="build-progress" />继续搭建 · 第 {state.plan.step + 1} 步
      </BrickButton>}
      <SamplePhotos onPick={choose} busy={busy} />
      {error && <p role="alert" className="error">{error}</p>}
      <Footer />
    </main>
  );
}
