import { lazy, startTransition, Suspense, use, useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadCatalog } from "./catalog";
import { BrickButton } from "./design/Bricks";
import { AppSnapshot, getNavigation, getState, restore, setState, subscribeApp, type AppState, type Navigation } from "./state";
import { commitBrowserRoute, previousScreen, restoredScroll } from "./browser-history";
import { BottomNav } from "./design/UI";
import { isMock, switchToRealRecognition } from "./demo-mode";
import { Home } from "./screens/Home";
import { PhotoGuide } from "./screens/PhotoGuide";
import "./route-motion.css";

const loadAssembly = () => import("./screens/Assembly");
const loadPlans = () => import("./screens/Plans").then(m => ({ default: m.Plans }));
const loadResults = () => import("./screens/Results").then(m => ({ default: m.Results }));
const loadTarget = () => import("./screens/Target").then(m => ({ default: m.Target }));
const loadInventory = () => import("./screens/Inventory").then(m => ({ default: m.Inventory }));
const Assembly = lazy(loadAssembly);
const Plans = lazy(loadPlans);
const Results = lazy(loadResults);
const Target = lazy(loadTarget);
const Inventory = lazy(loadInventory);
const Recognizing = lazy(() => import("./screens/Recognizing").then(m => ({ default: m.Recognizing })));
const Settings = lazy(() => import("./screens/Settings").then(m => ({ default: m.Settings })));
const Works = lazy(() => import("./screens/Works").then(m => ({ default: m.Works })));

function warmHomeRoutes() {
  const routes = [loadTarget, loadResults, loadPlans, loadInventory, loadAssembly];
  let stopped = false;
  let scheduled = false;
  let idle: number | undefined;
  let timer: number;
  const schedule = () => {
    if (stopped || scheduled || !routes.length || document.hidden || getState().screen !== "home") return;
    scheduled = true;
    const load = () => {
      if (stopped || document.hidden || getState().screen !== "home") { scheduled = false; return; }
      // React.lazy shares the browser module cache with these speculative imports.
      void routes.shift()!().catch(() => {}).then(() => { scheduled = false; schedule(); });
    };
    if (window.requestIdleCallback) idle = window.requestIdleCallback(load, { timeout: 2000 });
    else timer = window.setTimeout(load, 100);
  };
  // Give the initial paint, photos and the first tap priority over speculative downloads.
  timer = window.setTimeout(schedule, 1600);
  document.addEventListener("visibilitychange", schedule);
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    document.removeEventListener("visibilitychange", schedule);
  };
}

type View = { snapshot: AppState; navigation: Navigation };

function Routes({ catalogReady }: { catalogReady: Promise<void> }) {
  const [view, setView] = useState<View>(() => ({ snapshot: getState(), navigation: getNavigation() }));
  const visible = useRef(view.snapshot.screen);
  useLayoutEffect(() => { visible.current = view.snapshot.screen; }, [view.snapshot.screen]);
  useLayoutEffect(() => subscribeApp((snapshot, navigation) => {
    const update = () => setView({ snapshot, navigation });
    if (snapshot.screen === visible.current) update();
    else startTransition(update);
  }), []);

  return <AppSnapshot.Provider value={view.snapshot}>
    <RoutedPage key={view.snapshot.screen} view={view} catalogReady={catalogReady} />
    {["home", "inventory", "works"].includes(view.snapshot.screen) && <BottomNav screen={view.snapshot.screen} />}
  </AppSnapshot.Provider>;
}

function RoutedPage({ view: { snapshot: s, navigation: { motion, anchor } }, catalogReady }: { view: View; catalogReady: Promise<void> }) {
  const [entryMotion] = useState(motion);
  // The landing page and photo intake only need the locally restored inventory count.
  if (s.screen !== "home" && s.screen !== "photo-guide") use(catalogReady);
  useLayoutEffect(() => {
    commitBrowserRoute(s, { motion, anchor });
    document.body.dataset.screen = s.screen;
    const destination = anchor && document.getElementById(anchor);
    if (destination) destination.scrollIntoView({ block: "start" });
    else if (motion === "forward") window.scrollTo(0, 0);
    else if (s.screen !== "target" && motion === "back") window.scrollTo(0, restoredScroll(s.screen));
  }, [s.screen, anchor]);
  useEffect(() => {
    if (s.screen === "home") return warmHomeRoutes();
  }, [s.screen]);
  const openPhoto = () => setState({ screen: "photo-guide", target: undefined, photoMode: "new", reuseInventory: false });
  const home = () => setState({ screen: "home" }, "back");
  const viewPage = () => {
    switch (s.screen) {
      case "target":
        return <Target category={s.target?.category ?? "toy"} onBack={home} onSelect={target => setState({ target, screen: s.reuseInventory ? "results" : "photo-guide", photoMode: "new" })} />;
      case "photo-guide":
        return <PhotoGuide consented={s.consented} onConsent={() => setState({ consented: true })}
          onBack={() => setState({ screen: previousScreen("photo-guide") ?? "home" }, "back")}
          onPrivacy={() => setState({ screen: "settings", privacyReturn: "photo-guide" })}
          onReuse={!s.photoMode || s.photoMode === "new" ? () => setState({ screen: "results", reuseInventory: true }) : undefined} />;
      case "recognizing": return <Recognizing />;
      case "results": return <Results />;
      case "plans": return <Plans />;
      case "inventory": return <Inventory />;
      case "settings": return <Settings />;
      case "works": return <Works />;
      case "detail": return s.selected ? <Assembly screen="detail" /> : <Plans />;
      case "build": if (s.plan) return <Assembly screen="build" />; break;
      case "done": if (s.plan) return <Assembly screen="done" />; break;
    }
    return <Home onPhoto={openPhoto}
      onTarget={category => setState({ screen: "target", target: { category }, reuseInventory: false, photoMode: "new" })}
      onReuse={() => setState({ screen: "target", target: { category: "toy" }, reuseInventory: true, photoMode: "new" })}
      onSettings={() => setState({ screen: "settings", privacyReturn: "home" })}
      onSampleStart={() => setState({ target: undefined, reuseInventory: false, photoMode: "new" })} />;
  };
  return <div className="route-frame" data-motion={entryMotion} data-entering={entryMotion !== "initial" && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "" : undefined}
    onAnimationEnd={event => {
      if (event.target === event.currentTarget) event.currentTarget.removeAttribute("data-entering");
    }}>
    {viewPage()}
  </div>;
}

export function App() {
  const [boot, setBoot] = useState<{ catalogReady: Promise<void> }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    const fail = () => { if (live) setError(true); };
    const catalogReady = loadCatalog().then(() => {}, fail);
    void restore().then(() => { if (live) setBoot({ catalogReady }); }, fail);
    return () => { live = false; };
  }, []);
  const loading = <div className="screen center muted" role="status">加载中…</div>;
  return <>
    {isMock() && <aside className="demo-banner" aria-label="演示模式">
      <strong>演示模式：照片不会被识别</strong>
      <button type="button" onClick={switchToRealRecognition}>切换到真实识别</button>
    </aside>}
    {error ? <div className="screen center">
    <p className="big-text">😕 零件资料没有加载成功，请刷新页面再试</p>
    <BrickButton onClick={() => location.reload()}>刷新</BrickButton>
    </div> : boot ? <Suspense fallback={loading}><Routes catalogReady={boot.catalogReady} /></Suspense> : loading}
  </>;
}
