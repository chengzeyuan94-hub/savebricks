// Build-time guard for font-size declarations and the length tokens they reference.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
function cssFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? cssFiles(path) : path.endsWith(".css") ? [path] : [];
  });
}
const problems = [];
for (const file of process.argv.slice(2).length ? process.argv.slice(2) : cssFiles(root)) {
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\n]/g, " "));
  for (const m of css.matchAll(/(?:^|[;{\s])(?<property>font-size|--font-[\w-]+)\s*:\s*(?<value>[^;}]+)/g)) {
    const {property, value} = m.groups;
    const lengths = [...value.matchAll(/(-?(?:\d+\.?\d*|\.\d+))(px|rem|em|pt)\b/g)];
    const small = lengths.some(([,number,unit]) => Number(number) * (unit === "px" ? 1 : unit === "pt" ? 4/3 : 16) < 14);
    if (small || (property === "font-size" && !value.includes("var(--font-"))) {
      const line = css.slice(0,m.index).split("\n").length;
      problems.push(relative(root,file) + ":" + line + " " + property + ": " + value.trim());
    }
  }
}
if (problems.length) {
  console.error("字号需引用设计 token，最小为 14px。\n" + problems.join("\n"));
  process.exitCode = 1;
} else console.log("字号检查通过（最小 14px）。");
