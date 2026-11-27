import { useEffect, useRef, useState } from "react";
import { RecognizeError, recognize } from "../api";
import { getPhotoUrl, setState, useApp } from "../state";
import { Footer } from "../ui";

export function Recognizing() {
  const s = useApp();
  const [elapsed, setElapsed] = useState(0);
  const [err, setErr] = useState<RecognizeError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => {
    const url = getPhotoUrl();
    if (!url || !s.photoSize) {
      setState({ screen: "home" });
      return;
    }
    const c = new AbortController();
    ctl.current = c;
    setErr(null);
    const t0 = performance.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed((performance.now() - t0) / 1000), 200);
    (async () => {
      try {
        const blob = await fetch(url).then((r) => r.blob());
        const rec = await recognize(blob, s.photoSize!, c.signal);
        if (c.signal.aborted) return;
        setState({ recognition: rec, screen: "results" });
      } catch (e) {
        if (c.signal.aborted) return;
        setErr(e instanceof RecognizeError ? e : new RecognizeError("server", "识别失败了，请再试一次"));
      } finally {
        clearInterval(timer);
      }
    })();
    return () => {
      c.abort();
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const url = getPhotoUrl();
  return (
    <div className="screen recognizing">
      <div className={`scan-photo ${err ? "stopped" : ""}`}>
        {url && <img src={url} alt="你的照片" />}
        {!err && <div className="scan-line" />}
      </div>
      {!err ? (
        <div className="scan-status" data-testid="recognizing">
          <div className="dots">
            <i />
            <i />
            <i />
          </div>
          <p className="big-text">正在认积木…</p>
          <p className="muted">已经 {Math.floor(elapsed)} 秒，零件多的照片要久一点</p>
          <button className="btn ghost" onClick={() => (ctl.current?.abort(), setState({ screen: "home" }))}>
            取消
          </button>
        </div>
      ) : (
        <div className="scan-status" data-testid="recognize-error">
          <p className="big-text">😕 {err.message}</p>
          {err.kind === "offline" && <p className="muted">在项目文件夹里运行 <code>./dev.sh</code>，等它显示已启动后再点“再试一次”。</p>}
          <button className="btn primary big" onClick={() => setAttempt((a) => a + 1)} data-testid="retry">
            再试一次
          </button>
          <button className="btn ghost" onClick={() => setState({ screen: "home" })}>
            换一张照片
          </button>
        </div>
      )}
      <Footer />
    </div>
  );
}
