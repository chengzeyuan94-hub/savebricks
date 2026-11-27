import { useRef, useState } from "react";
import { prepareImage } from "../api";
import { inventoryCount, resetAll, setPhoto, setState, useApp } from "../state";
import { Footer } from "../ui";

const SAMPLES = [
  { file: "01.jpg", label: "摊在毛巾上" },
  { file: "02.jpg", label: "一大堆特写" },
  { file: "03.jpg", label: "收纳箱" },
];

export async function startWithBlob(blob: Blob) {
  const img = await prepareImage(blob);
  await setPhoto(img.blob);
  setState({
    screen: "recognizing",
    photoSize: { width: img.width, height: img.height },
    recognition: undefined,
    edits: {},
    added: [],
    consumedDetections: [],
    consumedAdded: [],
    selected: undefined,
    plan: undefined,
  });
}

export function Home() {
  const s = useApp();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const have = s.recognition ? inventoryCount(s) : 0;

  const pick = async (f: File | Blob | undefined | null) => {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      await startWithBlob(f);
    } catch {
      setErr("这张图片打不开，换一张试试");
    } finally {
      setBusy(false);
    }
  };
  const sample = async (file: string) => {
    setBusy(true);
    try {
      const b = await fetch(`${import.meta.env.BASE_URL}samples/${file}`).then((r) => r.blob());
      await pick(b);
    } catch {
      setErr("示例照片加载失败");
      setBusy(false);
    }
  };

  return (
    <div className="screen home">
      <div className="hero">
        <div className="logo">拼啥</div>
        <p className="tagline">拍一张散装积木的照片，看看能拼出什么</p>
      </div>

      <div className="home-actions">
        <button className="btn primary big" onClick={() => cam.current?.click()} disabled={busy} data-testid="take-photo">
          📷 拍一堆积木
        </button>
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="camera-input" />
        <button className="btn secondary" onClick={() => gal.current?.click()} disabled={busy} data-testid="pick-photo">
          🖼️ 从相册选
        </button>
        <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="file-input" />
        {have > 0 && (
          <button className="btn ghost" onClick={() => setState({ screen: "results" })} data-testid="last-inventory">
            上次的零件（{have} 件）›
          </button>
        )}
        {err && <p className="error">{err}</p>}
      </div>

      <section className="tips">
        <div className="tip">
          <b>🧺</b>摊开，别叠在一起
        </div>
        <div className="tip">
          <b>⬜</b>纯色背景
        </div>
        <div className="tip">
          <b>💡</b>光线亮，从正上方拍
        </div>
      </section>

      <section className="samples">
        <h2>试试示例照片</h2>
        <div className="sample-row">
          {SAMPLES.map((x, i) => (
            <button key={x.file} className="sample" onClick={() => sample(x.file)} disabled={busy} data-testid={`sample-${i + 1}`}>
              <img src={`${import.meta.env.BASE_URL}samples/${x.file}`} alt={x.label} loading="lazy" />
              <span>{x.label}</span>
            </button>
          ))}
        </div>
      </section>

      <p className="privacy">🔒 照片只在这台电脑上的识别服务里处理，不会上传到网上</p>
      {s.recognition && (
        <button
          className="btn ghost small-link"
          onClick={() => confirm("要清除这台设备上保存的照片和零件吗？") && void resetAll()}
          data-testid="clear-data"
        >
          清除本机保存的照片和零件
        </button>
      )}
      <Footer />
    </div>
  );
}
