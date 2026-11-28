import { registerDialog } from "./browser-history";
import { useCallback, useLayoutEffect, useRef } from "react";
import "./dialog-motion.css";

const reducedMotion = "(prefers-reduced-motion: reduce)";
let modalCount = 0;

// Some embedded mobile browsers expose <dialog> without the top-layer methods.
function openModal(node: HTMLDialogElement) {
  if (typeof node.showModal === "function" && typeof node.close === "function") {
    node.showModal();
    return () => node.close();
  }
  const previous = document.activeElement;
  const scrim = document.createElement("div");
  scrim.className = "dialog-fallback-scrim";
  scrim.setAttribute("aria-hidden", "true");
  node.before(scrim);
  node.dataset.modalFallback = "true";
  node.setAttribute("open", "");
  const controls = () => Array.from(node.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([hidden]):not([disabled]), a[href], [tabindex="0"]'
  )).filter(element => element.getClientRects().length > 0);
  controls()[0]?.focus({ preventScroll: true });
  const keydown = (event: KeyboardEvent) => {
    if (Array.from(document.querySelectorAll("dialog[open]")).at(-1) !== node) return;
    if (event.key === "Escape") {
      event.preventDefault();
      node.dispatchEvent(new Event("cancel", { cancelable: true }));
    }
    if (event.key !== "Tab") return;
    const items = controls();
    const first = items[0], last = items[items.length - 1];
    if (!items.includes(document.activeElement as HTMLElement) ||
        (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };
  document.addEventListener("keydown", keydown);
  return () => {
    document.removeEventListener("keydown", keydown);
    scrim.remove();
    node.removeAttribute("open");
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
  };
}

/** Keep native modality (focus, Escape, inert background) through the last exit frame. */
export function useDialogMotion() {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<(() => void) | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const historyEntry = useRef<ReturnType<typeof registerDialog> | null>(null);

  const finish = useCallback(() => {
    const action = pending.current;
    if (!action) return;
    pending.current = null;
    window.clearTimeout(timer.current);
    action();
  }, []);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const close = openModal(node);
    historyEntry.current = registerDialog(() => node.dispatchEvent(new Event("cancel", { cancelable: true })));
    modalCount++;
    document.documentElement.classList.add("modal-scroll-lock");
    const media = matchMedia(reducedMotion);
    const motionChanged = () => { if (media.matches) finish(); };
    const panel = node.querySelector<HTMLElement>(".sheet") ?? node;
    const transitionEnded = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "transform") finish();
    };
    panel.addEventListener("transitionend", transitionEnded);
    media.addEventListener("change", motionChanged);
    return () => {
      panel.removeEventListener("transitionend", transitionEnded);
      historyEntry.current?.unregister();
      historyEntry.current = null;
      close();
      if (--modalCount === 0) document.documentElement.classList.remove("modal-scroll-lock");
      media.removeEventListener("change", motionChanged);
      window.clearTimeout(timer.current);
      pending.current = null;
    };
  }, [finish]);

  const exit = useCallback((action: () => void) => {
    const node = dialog.current;
    if (!node || pending.current) return;
    pending.current = action;
    historyEntry.current?.retire();
    if (matchMedia(reducedMotion).matches) {
      finish();
      return;
    }
    node.dataset.closing = "true";
    const controls = node.querySelector<HTMLElement>(".sheet, .entry-consent-card");
    if (controls) controls.inert = true;
    // Interrupted transitions (e.g. a hidden tab) need a fallback to the normal transitionend.
    timer.current = window.setTimeout(finish, 260);
  }, [finish]);

  return { dialog, exit };
}
