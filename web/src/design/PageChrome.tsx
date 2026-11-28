import type { ReactNode } from "react";
import { Icon } from "./UI";
import { useApp } from "../state";

export function TopBar({ title, onBack, right }: { title?: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-btn" onClick={onBack} aria-label="返回" data-testid="back">
          <Icon name="back" />
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
      <h1 className="topbar-title">{title}</h1>
      <span className="topbar-right">{right}</span>
    </header>
  );
}

export function Footer() {
  const { screen } = useApp();
  return screen === "home" || screen === "settings" ? <footer className="footer">本产品与乐高集团无关联</footer> : null;
}
