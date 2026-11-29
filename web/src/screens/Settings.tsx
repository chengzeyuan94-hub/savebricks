import { useState } from "react";
import { BrickButton, BrickCard } from "../design/Bricks";
import { Icon } from "../design/UI";
import { Footer, Sheet, TopBar } from "../ui";
import { resetAll, setState, useApp } from "../state";
import lifecycle from "../assets/illustrations/photo-lifecycle.svg";
import { privacyCopy } from "../privacy-copy";
import "./collection-views.css";

export function Settings() {
  const s = useApp();
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const copy = privacyCopy();
  const back = () => setState({ screen: s.privacyReturn ?? "home", privacyReturn: undefined }, "back");
  return <main className="screen privacy-screen">
    <TopBar title="设置与隐私" onBack={back} />
    <BrickCard as="section" className="privacy-card privacy-flow">
      <h2>照片去哪了？</h2>
      <img src={lifecycle} alt={copy.flowAlt} />
      {copy.flow.map(line => <p key={line}>{line}</p>)}
    </BrickCard>
    <BrickCard as="section" className="privacy-card">
      <h2>这台设备上存了</h2>
      <ul>{[["inventory","零件清单"],["album","找件用的压缩照片"],["build-progress","搭建进度"],["star","我的作品"]].map(([icon,text]) => <li key={icon}><span className="privacy-data-icon"><Icon name={icon} size={19} /></span>{text}</li>)}</ul>
    </BrickCard>
    <BrickCard as="section" className="privacy-card stats-card">
      <div><h2 id="stats-label">匿名使用统计</h2><p>不含照片，仅保存开关状态。</p></div>
      <button className="stats-toggle" role="switch" aria-labelledby="stats-label" aria-checked={s.analytics} onClick={() => setState({ analytics: !s.analytics })}><i /></button>
    </BrickCard>
    <BrickButton variant="danger" className="delete-local" data-testid="clear-data" disabled={clearing} onClick={() => setConfirm(true)}><Icon name="trash" />清除本机全部数据</BrickButton>
    <Footer />
    {confirm && <Sheet title="清除这台设备的数据？" testId="clear-confirm" onClose={() => setConfirm(false)}>{exit => <>
      <p>照片、零件、作品和搭建进度都会删除，清除后无法恢复。</p>
      <div className="privacy-confirm-actions"><BrickButton variant="secondary" onClick={() => exit(() => setConfirm(false))}>保留数据</BrickButton>
      <BrickButton variant="danger" onClick={() => exit(async () => {
        setConfirm(false);
        setClearing(true);
        try { await resetAll(); } finally { setClearing(false); }
      })}>确认清除</BrickButton></div>
    </>}</Sheet>}
  </main>;
}
