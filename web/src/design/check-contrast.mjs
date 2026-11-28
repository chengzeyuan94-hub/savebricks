// Run with: node web/src/design/check-contrast.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const values = new Map(Array.from(css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g), ([, name, value]) => [name, value.trim()]));
function luminance(name) {
  let value = values.get("--" + name);
  const seen = new Set();
  while (value?.startsWith("var(")) {
    assert(!seen.has(value), "Circular token " + name);
    seen.add(value);
    value = values.get(value.slice(4, -1));
  }
  assert.match(value ?? "", /^#[a-f\d]{6}$/i, name);
  const [r, g, b] = value.slice(1).match(/../g).map(hex => {
    const channel = parseInt(hex, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Use the body-text threshold even for button labels so the compact controls can reuse these pairs.
const pairs = [
  ["text", "canvas"], ["text", "surface"], ["text-muted", "canvas"], ["text-muted", "surface"],
  ["text-on-primary", "action-primary"], ["text-on-primary", "action-next"], ["action-secondary-ink", "action-secondary"],
  ["action-danger-ink", "action-danger-surface"], ["action-disabled-ink", "action-disabled"],
  ["badge-ready-fill", "surface"], ["badge-alternate-fill", "surface"], ["badge-missing-ink", "surface"],
  ["ink", "brick-yellow"], ["ink", "stud-light"], ["paper", "surface-inverse"],
];
// Require the five visible states even if a future edit removes a token pair.
for (const tone of ["ready", "confirm", "missing", "alternate", "unknown"]) {
  assert(values.has("--badge-" + tone + "-ink") && values.has("--badge-" + tone + "-fill"), "Missing badge colours: " + tone);
}
for (const name of values.keys()) {
  if (name.startsWith("--badge-") && name.endsWith("-ink"))
    pairs.push([name.slice(2), name.slice(2, -3) + "fill"]);
}
for (const [ink, background] of pairs) {
  const a = luminance(ink), b = luminance(background);
  const ratio = (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
  console.log(`${ink} / ${background}: ${ratio.toFixed(2)}:1`);
  assert(ratio >= 4.5, "Insufficient contrast: " + ink + " / " + background);
}
