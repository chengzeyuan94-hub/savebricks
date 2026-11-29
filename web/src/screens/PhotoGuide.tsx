import { useEffect, useRef, useState } from "react";
import { PhotoDecodeError, photoTakingTip } from "../photo-quality";
import guideArt from "../assets/illustrations/photo-guide.svg?url";
import { BrickButton, BrickCard } from "../design/Bricks";
import { Icon } from "../design/UI";
import { beginRecognition, getNavigation, getState, inventoryCount, setState, useApp } from "../state";
import { TopBar } from "../design/PageChrome";
import { useDialogMotion } from "../dialog-motion";
import { privacyCopy } from "../privacy-copy";
import "./entry-views.css";

const SAMPLES = [
  { file: "01.jpg", label: "摊在毛巾上" },
  { file: "02.jpg", label: "一大堆特写" },
  { file: "03.jpg", label: "收纳箱" },
];

export async function startWithBlob(blob: Blob, ready = () => true) {
  const { prepareImage } = await import("../api");
  const prepared = await prepareImage(blob);
  if (ready()) {
    await beginRecognition(prepared.blob, { width: prepared.width, height: prepared.height }, prepared.blob === blob ? undefined : blob, blob instanceof File);
  }
}

/** Keep the previous photo and inventory usable until a new detection has succeeded. */
export function usePhotoIntake(onReady?: () => void) {
  const mounted = useRef(false);
  const pending = useRef(false);
  const screen = useApp().screen;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function choose(source: File | string) {
    if (pending.current) return;
    // A new photo tap on a still-visible page supersedes any unfinished navigation.
    if (getState().screen !== screen) setState({ screen });
    const owner = getNavigation();
    const stillHere = () => mounted.current && getNavigation() === owner;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      let blob: Blob;
      if (typeof source === "string") {
        const response = await fetch(`${import.meta.env.BASE_URL}samples/${source}`);
        if (!response.ok) throw new Error();
        blob = await response.blob();
      } else {
        blob = source;
      }
      if (!stillHere()) return;
      await startWithBlob(blob, () => {
        if (!stillHere()) return false;
        onReady?.();
        return true;
      });
    } catch (reason) {
      if (stillHere()) {
        setError(typeof source === "string" ? "示例照片加载失败，请再试一次" : reason instanceof PhotoDecodeError ? reason.message : "这张照片打不开，换一张试试");
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return { busy, error, choose };
}

export function SamplePhotos({ busy, onPick }: { busy: boolean; onPick: (file: string) => void }) {
  return (
    <section className="entry-samples">
      <h2>试试示例照片</h2>
      <div className="entry-sample-row">
        {SAMPLES.map((sample, i) => (
          <button key={sample.file} disabled={busy} onClick={() => onPick(sample.file)} data-testid={`sample-${i + 1}`}>
            <img src={`${import.meta.env.BASE_URL}samples/${sample.file}`} alt="" />
            <span>{sample.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

type PhotoGuideProps = {
  consented: boolean;
  onConsent: () => void;
  onPrivacy: () => void;
  onBack: () => void;
  onReuse?: () => void;
};

export function PhotoGuide({ consented, onConsent, onPrivacy, onBack, onReuse }: PhotoGuideProps) {
  const { busy, error, choose } = usePhotoIntake();
  const count = inventoryCount(useApp());
  const [ask, setAsk] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const nextPicker = useRef<HTMLInputElement | null>(null);
  function requestFile(input: HTMLInputElement | null) {
    if (consented) input?.click();
    else {
      nextPicker.current = input;
      setAsk(true);
    }
  }
  function dismiss() {
    nextPicker.current = null;
    setAsk(false);
  }

  return (
    <main className="screen entry-screen entry-guide" data-testid="photo-guide">
      <TopBar title="拍照引导" onBack={onBack} />
      <BrickCard as="div" className="entry-guide-picture">
        <img className="entry-guide-art" src={guideArt} width="400" height="266" alt="从正上方拍下摊开的积木，避免把零件叠在一起" />
      </BrickCard>
      <h2 className="entry-guide-tip">摊开、别叠、整堆入镜、从上往下拍</h2>
      <p className="entry-guide-background-tip">{photoTakingTip}</p>
      <div className="entry-guide-actions">
        <BrickButton variant="primary" disabled={busy} onClick={() => requestFile(camera.current)} data-testid="take-photo">
          <Icon name="camera" /> 拍照
        </BrickButton>
        <BrickButton variant="secondary" disabled={busy} onClick={() => requestFile(album.current)} data-testid="pick-photo">
          <Icon name="album" /> 从相册选
        </BrickButton>
      </div>
      <input ref={camera} type="file" accept="image/*" hidden capture="environment" data-testid="camera-input"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f && consented) void choose(f); }} />
      <input ref={album} type="file" accept="image/*,.heic,.heif" hidden data-testid="file-input"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f && consented) void choose(f); }} />
      {onReuse && count > 0 && (
        <BrickButton variant="yellow" className="entry-reuse" onClick={onReuse} disabled={busy} data-testid="last-inventory">
          <Icon name="parts-stack" /> 用上次的零件 · {count} 块 <Icon name="chevron-right" size={20} />
        </BrickButton>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <SamplePhotos busy={busy} onPick={choose} />
      {ask && <ConsentDialog onDismiss={dismiss} onPrivacy={onPrivacy} onAgree={() => {
        onConsent();
        // Launch the native picker inside its original user gesture (required on mobile).
        nextPicker.current?.click();
        nextPicker.current = null;
      }} />}
    </main>
  );
}


function ConsentDialog({ onDismiss, onPrivacy, onAgree }: { onDismiss: () => void; onPrivacy: () => void; onAgree: () => void }) {
  const { dialog, exit } = useDialogMotion();
  const copy = privacyCopy();
  return <dialog className="entry-consent" ref={dialog} aria-modal="true" aria-labelledby="entry-consent-title"
    onCancel={e => { e.preventDefault(); exit(onDismiss); }} data-testid="photo-consent">
    <BrickCard as="div" className="entry-consent-card">
      <span className="entry-shield"><Icon name="shield-lock" size={34} /></span>
      <h2 id="entry-consent-title">{copy.consentTitle[0]}<br />{copy.consentTitle[1]}</h2>
      {copy.consentNote && <p className="entry-consent-note" data-testid="consent-note">{copy.consentNote}</p>}
      <BrickButton variant="next" className="entry-accept" autoFocus data-testid="agree" onClick={() => {
        if (dialog.current?.dataset.closing) return;
        onAgree();
        exit(onDismiss);
      }}><Icon name="check" /> 同意并继续</BrickButton>
      <div className="entry-consent-links">
        <button onClick={() => exit(() => { onDismiss(); onPrivacy(); })}>看看隐私说明</button>
        <button onClick={() => exit(onDismiss)}>先不拍</button>
      </div>
    </BrickCard>
  </dialog>;
}
