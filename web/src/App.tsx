import { useEffect, useState } from "react";
import { loadCatalog } from "./catalog";
import { loadLibrary } from "./engine";
import { restore, useApp } from "./state";
import { Build } from "./screens/Build";
import { Detail } from "./screens/Detail";
import { Done } from "./screens/Done";
import { Home } from "./screens/Home";
import { Plans } from "./screens/Plans";
import { Recognizing } from "./screens/Recognizing";
import { Results } from "./screens/Results";

export function App() {
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const s = useApp();

  useEffect(() => {
    (async () => {
      try {
        await loadCatalog();
        await restore();
        void loadLibrary();
        setReady(true);
      } catch {
        setErr("零件资料没有加载成功，请刷新页面再试");
      }
    })();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.body.dataset.screen = s.screen;
  }, [s.screen]);

  if (err)
    return (
      <div className="screen center">
        <p className="big-text">😕 {err}</p>
        <button className="btn primary" onClick={() => location.reload()}>
          刷新
        </button>
      </div>
    );
  if (!ready) return <div className="screen center muted">加载中…</div>;

  let screen = s.screen;
  if ((screen === "results" || screen === "plans") && !s.recognition && !s.added.length) screen = "home";
  switch (screen) {
    case "recognizing":
      return <Recognizing />;
    case "results":
      return s.recognition ? <Results /> : <Home />;
    case "plans":
      return <Plans />;
    case "detail":
      return s.selected ? <Detail /> : <Plans />;
    case "build":
      return s.plan ? <Build /> : <Home />;
    case "done":
      return s.plan ? <Done /> : <Home />;
    default:
      return <Home />;
  }
}
