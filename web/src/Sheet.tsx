import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { BrickCard } from "./design/Bricks";
import { Icon } from "./design/UI";
import { useDialogMotion } from "./dialog-motion";

type CloseAfterExit = (action: () => void) => void;
interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode | ((close: CloseAfterExit) => ReactNode);
  footer?: ReactNode | ((close: CloseAfterExit) => ReactNode);
  testId?: string;
  className?: string;
  open?: boolean;
}

export function Sheet({ title, onClose, children, footer, testId, className, open = true }: SheetProps) {
  const { dialog, exit } = useDialogMotion();
  const drag = useRef<{ id: number; startY: number; previousY: number; previousTime: number; velocity: number }>(null);
  useLayoutEffect(() => { if (!open) exit(onClose); }, [open, exit, onClose]);

  function down(e: PointerEvent<HTMLElement>) {
    if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest("button") || dialog.current?.dataset.closing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, startY: e.clientY, previousY: e.clientY, previousTime: e.timeStamp, velocity: 0 };
    dialog.current!.dataset.dragging = "true";
  }
  function move(e: PointerEvent<HTMLElement>) {
    const gesture = drag.current;
    if (gesture?.id !== e.pointerId) return;
    const dy = e.clientY - gesture.startY;
    dialog.current!.style.setProperty("--drag-y", Math.max(0, dy) + "px");
    const dt = e.timeStamp - gesture.previousTime;
    if (dt > 0) gesture.velocity = (e.clientY - gesture.previousY) / dt;
    gesture.previousY = e.clientY;
    gesture.previousTime = e.timeStamp;
  }
  function release(e: PointerEvent<HTMLElement>, cancelled = false) {
    const gesture = drag.current;
    if (gesture?.id !== e.pointerId) return;
    drag.current = null;
    const node = dialog.current!;
    const distance = e.clientY - gesture.startY;
    const fast = e.timeStamp - gesture.previousTime < 90 && gesture.velocity > .65;
    delete node.dataset.dragging;
    if (!cancelled && (distance >= 90 || (distance > 20 && fast))) exit(onClose);
    node.style.removeProperty("--drag-y");
  }
  return <dialog ref={dialog} className="sheet-backdrop" aria-label={title} aria-modal="true"
    onCancel={e => { if (e.target === e.currentTarget) { e.preventDefault(); exit(onClose); } }}
    onClick={e => { if (e.target === e.currentTarget) exit(onClose); }}>
    <BrickCard as="div" className={className ? `sheet ${className}` : "sheet"} data-testid={testId}>
      <div className="sheet-head" onPointerDown={down} onPointerMove={move}
        onPointerUp={e => release(e)} onLostPointerCapture={e => release(e, true)} onPointerCancel={e => release(e, true)}>
        <i className="sheet-handle" aria-hidden="true" />
        <h2>{title}</h2>
        <button className="icon-btn" onClick={() => exit(onClose)} aria-label="关闭" data-testid="sheet-close"><Icon name="cross" /></button>
      </div>
      <div className="sheet-body">{typeof children === "function" ? children(exit) : children}</div>
      {footer && <div className="sheet-footer">{typeof footer === "function" ? footer(exit) : footer}</div>}
    </BrickCard>
  </dialog>;
}
