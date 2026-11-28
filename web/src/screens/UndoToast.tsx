import { useCallback, useEffect, useState } from "react";

export type UndoDeletion = { count: number; restore: () => void };

export function useDeletionToast() {
  const [notice, setNotice] = useState<{ deletion: UndoDeletion; key: number } | null>(null);
  const close = useCallback(() => setNotice(null), []);
  const offerUndo = (deletion: UndoDeletion) => setNotice(old => ({ deletion, key: (old?.key ?? 0) + 1 }));
  return { offerUndo, toast: notice && <UndoToast key={notice.key} deletion={notice.deletion} onClose={close} /> };
}

function UndoToast({ deletion, onClose }: { deletion: UndoDeletion; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || leaving) return;
    const timer = window.setTimeout(() => setLeaving(true), 6500);
    return () => window.clearTimeout(timer);
  }, [paused, leaving]);

  useEffect(() => {
    if (!leaving) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { onClose(); return; }
    const timer = window.setTimeout(onClose, 150);
    return () => window.clearTimeout(timer);
  }, [leaving, onClose]);

  return <div className="rv-undo-wrap"><div className="rv-undo" data-leaving={leaving}
    onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    <span role="status">已删除 {deletion.count} 块零件</span>
    <button type="button" disabled={leaving} onClick={() => { deletion.restore(); setLeaving(true); }}>撤销</button>
  </div></div>;
}
