import { type CSSProperties } from "react";
import { setState, type Screen } from "../state";

const iconFiles = import.meta.glob<string>("../assets/icons/*.svg", { eager: true, import: "default", query: "?url&no-inline" });

export function Icon({ name, size = 24 }: { name: string; size?: number }) {
  const src = iconFiles[`../assets/icons/${name}.svg`];
  return <span aria-hidden="true" className="design-icon" style={{ "--glyph": `url("${src}")`, width: size, height: size } as CSSProperties} />;
}

const destinations = [
  { screen: "home", label: "首页", icon: "home" },
  { screen: "inventory", label: "我的零件", icon: "brick" },
  { screen: "works", label: "我的作品", icon: "star" },
] as const;

export function BottomNav({ screen }: { screen: Screen }) {
  return <nav className="main-nav" aria-label="主导航">
    {destinations.map(item => <button key={item.screen} aria-current={item.screen === screen ? "page" : undefined} onClick={() => setState({ screen: item.screen }, "tab")} data-testid={`nav-${item.screen}`}>
      <Icon name={item.icon} size={22} /><span>{item.label}</span>
    </button>)}
  </nav>;
}
