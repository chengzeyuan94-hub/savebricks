// Use the standard web renderer with an index containing just this release's new IDs.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { createServer } from "vite";
import { root } from "../src/lib";
import { v9HandfulDesigns } from "./v9-miniatures";

const web = path.join(root, "web");
const ids = new Set(v9HandfulDesigns.map(d => d.id));
const index = JSON.parse(await readFile(path.join(web, "public/library/index.json"), "utf8"));
const models = index.models.filter((m: { id: string }) => ids.has(m.id));
if (models.length !== ids.size) throw new Error("请先发布本轮新图纸，再生成缩略图");

const server = await createServer({
  configFile: path.join(web, "vite.config.ts"),
  server: { host: "127.0.0.1", port: 5189, strictPort: true },
  logLevel: "error",
  plugins: [{
    name: "serve-new-models-for-thumbnails",
    configureServer(vite) {
      vite.middlewares.use("/library/index.json", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ...index, models }));
      });
    },
  }],
});
try {
  await server.listen();
  const { stdout } = await promisify(execFile)(process.execPath, [
    path.join(root, "e2e/warm-library-thumbs.mjs"), server.resolvedUrls!.local[0],
  ]);
  process.stdout.write(stdout);
} finally {
  await server.close();
}
