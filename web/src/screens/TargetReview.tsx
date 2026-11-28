import { useLayoutEffect, useRef, useState } from "react";
import { colourHex, colourName, describe, partName } from "../catalog";
import { BrickButton } from "../design/Bricks";
import { Icon } from "../design/UI";
import type { EffDet } from "../state";
import type { Recognition } from "../types";
import { PartThumb } from "../three/Thumb";
import { Photo, Sheet, cropAround } from "../ui";
import { canBatchWithPhoto, reviewCandidates, type ConfirmationChoice, type PendingBrick } from "../uncertain";
import "./target-review.css";

type Item = PendingBrick<EffDet>;

function ReviewPhoto({ rec, item, large = false }: { rec: Recognition; item: Item; large?: boolean }) {
  const id = item.detection.det.id;
  return <Photo rec={rec} crop={cropAround(rec, [id], large ? 1.9 : 2.1, large ? 1.48 : 1, large ? 25 : 16)}
    ids={[id]} highlight={new Set([id])} />;
}

function SingleReview({ rec, item, onPick }: {
  rec: Recognition; item: Item; onPick: (choice: ConfirmationChoice) => void;
}) {
  const d = item.detection;
  const [swatch, setSwatch] = useState(d.colour);
  const colours = [...new Set([d.colour, ...(d.det.colour_candidates ?? []).filter(c => c.score > 0).map(c => c.colour)])];
  const candidates = reviewCandidates(d);
  return <div className="review-single" data-testid="single-review" data-detection={d.det.id}>
    <div className="rv-crop"><ReviewPhoto rec={rec} item={item} large /></div>
    {colours.length > 1 && <div className="review-swatches" role="group" aria-label="照片里的颜色">
      {colours.map(colour => <button type="button" key={colour} aria-pressed={swatch === colour} onClick={() => setSwatch(colour)}>
        <i style={{ background: colourHex(colour) }} />{colourName(colour)}
      </button>)}
    </div>}
    <div className="review-options" role="group" aria-label="选择照片里的零件">
      {candidates.map(({ part }) => <button type="button" className="review-option" key={part}
        onClick={() => onPick({ part, colour: swatch })} data-testid="target-candidate" data-part={part}>
        <PartThumb part={part} colour={swatch} size={64} />
        <b>{partName(part)}</b><small><i style={{ background: colourHex(swatch) }} />{colourName(swatch)}</small>
      </button>)}
    </div>
  </div>;
}

export function TargetReview({ pending, checked, rec, distinct, onClose, onAccept, onSkip }: {
  pending: Item[]; checked: number; rec: Recognition; distinct?: ReadonlySet<string>; onClose: () => void;
  onAccept: (items: Item[]) => void; onSkip: (id: string) => void;
}) {
  const [editing, setEditing] = useState<string>();
  // Keep the last ballot visible while the completed review slides out.
  const lastBallot = useRef(pending);
  useLayoutEffect(() => { if (pending.length) lastBallot.current = pending; }, [pending]);
  const ballot = pending.length ? pending : lastBallot.current;
  const batch = ballot.filter(item => canBatchWithPhoto(item, distinct)).slice(0, 4);
  const single = batch.length < 2 ? ballot[0] : batch.find(item => item.detection.det.id === editing);
  const groups = new Map<string, Item[]>();
  for (const item of batch) {
    const key = item.choice.part + "|" + item.choice.colour;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  const progressRef = useRef<HTMLDivElement>(null);
  const pageKey = single?.detection.det.id ?? batch.map(item => item.detection.det.id).join(",");
  useLayoutEffect(() => {
    const progressNode = progressRef.current;
    if (progressNode?.parentElement) progressNode.parentElement.scrollTop = 0;
    progressNode?.focus({ preventScroll: true });
  }, [pageKey]);
  return <Sheet open={pending.length > 0} title={!distinct ? "核对照片" : single ? "这是哪一块？" : "对照照片，零件都对吗？"} onClose={onClose} testId="confirm-part-sheet"
    footer={!distinct ? undefined : single ? <div className="review-single-actions">
      <button type="button" className="btn ghost" onClick={() => { setEditing(undefined); onSkip(single.detection.det.id); }} data-testid="target-none">都不是</button>
      {batch.length >= 2 && <button type="button" className="btn ghost" onClick={() => setEditing(undefined)}>返回这组</button>}
    </div> : <BrickButton variant="next" className="review-accept" data-testid="confirm-batch" onClick={() => onAccept(batch)}>
      <Icon name="check" />这 {batch.length} 块都对
    </BrickButton>}>
    <div ref={progressRef} tabIndex={-1} className="rv-confirm-progress" role="status">
      本次已辨认 {checked} 块
    </div>
    {!distinct ? <p role="status">正在准备核对照片…</p> : single ? <SingleReview key={single.detection.det.id} rec={rec} item={single}
      onPick={choice => { setEditing(undefined); onAccept([{ ...single, choice }]); }} /> : <>
      <p className="review-hint">看形状和颜色，点照片可以改这一块。</p>
      <div className="review-groups">{[...groups].map(([key, items]) => {
        const { part, colour } = items[0].choice;
        return <section className="review-group" key={key}>
          <h3><PartThumb part={part} colour={colour} size={56} /><span>{describe(part, colour)}</span><b>×{items.length}</b></h3>
          <div className="review-photos">{items.map((item, i) => <div className="review-photo" key={item.detection.det.id}>
            <button type="button" className="review-edit" aria-label={"核对" + describe(part, colour)} data-testid="review-piece" data-part={part}
              data-colour={colour} data-detection={item.detection.det.id} onClick={() => setEditing(item.detection.det.id)}>
              <ReviewPhoto rec={rec} item={item} /><span>改这块</span>
            </button>
            <button type="button" className="review-reject" data-testid="reject-piece" data-detection={item.detection.det.id}
              aria-label={`第 ${i + 1} 张照片，不是这块`} onClick={() => onSkip(item.detection.det.id)}><span>× 不是这块</span></button>
          </div>)}</div>
        </section>;
      })}</div>
    </>}
  </Sheet>;
}
