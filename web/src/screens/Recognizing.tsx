import { useEffect, useState } from "react";
import { RecognizeError, recognize } from "../api";
import { demoPhotoNotice } from "../demo-mode";
import { BrickButton, BrickCard, BrickProgress } from "../design/Bricks";
import searching from "../assets/mascot/search.svg";
import { Icon } from "../design/UI";
import { cancelRecognition, completeRecognition, getPendingDemoUpload, getPendingPhotoSize, getPendingPhotoUrl, getPendingTaskId, setPendingTaskId } from "../state";
import { isMock } from "../demo-mode";
import { backendText, etaText, progressText, recognitionMode, type TaskProgress } from "../recognition-gateway";
import "./entry-views.css";

export function Recognizing() {
  const [wait, setWait] = useState<"starting" | "busy" | "retryable">("starting");
  const [error, setError] = useState<RecognizeError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<TaskProgress | undefined>();
  const [elapsed, setElapsed] = useState(0);
  const gateway = recognitionMode() === "gateway" && !isMock();
  // Results can still be loading after the store has moved this photo into inventory.
  // Timers and retries on the visible scan screen belong to the photo that opened it.
  const [{ photo, size, demoUpload }] = useState(() => ({
    photo: getPendingPhotoUrl(), size: getPendingPhotoSize(), demoUpload: getPendingDemoUpload(),
  }));

  useEffect(() => {
    if (!photo || !size) {
      cancelRecognition();
      return;
    }
    const controller = new AbortController();
    setError(null);
    setWait("starting");
    const started = Date.now();
    setElapsed(0);
    const clock = window.setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    // The gateway reports real progress, so it needs neither the "busy" guess nor a manual retry while waiting.
    const busyTimer = gateway ? undefined : window.setTimeout(() => setWait("busy"), 30_000);
    const retryTimer = gateway ? undefined : window.setTimeout(() => setWait("retryable"), 60_000);
    function stopWaitTimers() {
      window.clearTimeout(busyTimer);
      window.clearTimeout(retryTimer);
      window.clearInterval(clock);
    }
    async function run() {
      try {
        const response = await fetch(photo!, { signal: controller.signal });
        const result = await recognize(await response.blob(), size!, controller.signal, {
          taskId: getPendingTaskId(),
          onTask: setPendingTaskId,
          onProgress: p => { if (!controller.signal.aborted) setProgress(p); },
        });
        if (!controller.signal.aborted) await completeRecognition(result);
      } catch (e) {
        if (!controller.signal.aborted) {
          const failure = e instanceof RecognizeError ? e : new RecognizeError("server", "识别失败了，请再试一次");
          // An unreachable gateway keeps the task: the retry continues waiting for the same photo.
          if (failure.resubmit) setPendingTaskId(undefined);
          setError(failure);
        }
      } finally {
        stopWaitTimers();
      }
    }
    void run();
    return () => {
      controller.abort();
      stopWaitTimers();
    };
  }, [attempt, photo, size]);

  // The API returns a single completed result; the moving cells indicate ongoing work.
  return (
    <main className="screen entry-screen entry-recognizing">
      <header className="entry-scan-heading">
        <h1>{error ? "识别遇到问题" : "识别中"}</h1>
        <button className="entry-icon-button" onClick={() => cancelRecognition()} aria-label="取消识别"><Icon name="cross" /></button>
      </header>
      {demoUpload && <p className="demo-photo-note">{demoPhotoNotice}</p>}
      <div className="entry-scan-stage">
        <BrickCard as="div" className="entry-scan-photo">
          <div className="entry-scan-crop">
            {photo && <img src={photo} alt="这次要识别的积木照片" />}
            {!error && <i className="entry-scan-beam" aria-hidden="true" />}
          </div>
        </BrickCard>
        <img className="entry-scan-mascot" src={searching} alt="" />
      </div>
      {error ? (
        <section className="entry-scan-status" role="alert" data-testid="recognize-error">
          <h2>{error.message}</h2>
          {error.detail && <p>{error.detail}</p>}
          <BrickButton variant="primary" onClick={() => setAttempt(n => n + 1)} data-testid="retry">重试</BrickButton>
          <BrickButton variant="secondary" onClick={() => cancelRecognition()}>换一张照片</BrickButton>
        </section>
      ) : (
        <section className="entry-scan-status" data-testid="recognizing">
          <h2>{gateway ? progressText(progress) : "正在找零件…"}</h2>
          <BrickProgress max={10} />
          {gateway ? <>
            <p role="status" data-testid="recognition-progress">
              {[etaText(progress), `已经 ${elapsed} 秒`].filter(Boolean).join(" · ")}
            </p>
            {backendText(progress) && <p className="entry-scan-backend" data-testid="recognition-backend">{backendText(progress)}</p>}
            {elapsed >= 20 && <p className="entry-scan-leave">可以先去做别的，回来结果还在。</p>}
          </> : <p role="status">{wait === "starting" ? "识别完成后会自动显示结果。" : "电脑正在忙，可能要两分钟"}</p>}
          {wait === "retryable" && <BrickButton variant="secondary" data-testid="retry" onClick={() => setAttempt(n => n + 1)}>重试</BrickButton>}
          <BrickCard as="div" className="entry-tip-card"><Icon name="bulb" /> 2×4 的积木有 8 颗凸点</BrickCard>
        </section>
      )}
    </main>
  );
}
