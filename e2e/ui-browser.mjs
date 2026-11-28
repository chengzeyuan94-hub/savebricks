// Production assets over gzip/loopback. Keep timing runs independent of the phone preview and recognition API.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";

export const uiEvidenceDir = path.resolve(process.env.UI_EVIDENCE_DIR ?? "evidence/ui/v10-u4");
export const softwareArgs = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-rasterization"];
export const launchBrowser = () => chromium.launch({ channel: "chrome", args: softwareArgs });
export const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "zh-CN" };

export async function touchInput(page, engine) {
  // Playwright exposes CDP publicly. WK's local inspector transport supplies the native
  // multi-contact command, which its high-level touchscreen API currently limits to taps.
  const session = engine === "webkit" ? page._connection.toImpl(page).delegate._pageProxySession : await page.context().newCDPSession(page);
  let active = [];
  return (type, points = []) => {
    if (points.length) active = points;
    // CDP describes the remaining contacts. WK's release event names the contacts lifted.
    const touchPoints = engine === "webkit" && type === "touchEnd" ? active : points;
    return session.send("Input.dispatchTouchEvent", {type, modifiers:0, touchPoints});
  };
}
export async function serveBuild(directory, link) {
  const root = path.resolve(directory);
  const mime = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const file = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
    try {
      const body = await readFile(file);
      const ext = path.extname(file);
      const gzip = /\.(?:js|css|svg|html|json)$/.test(file);
      const payload = gzip ? gzipSync(body) : body;
      const headers = {
        "Content-Type": mime[ext] || "application/octet-stream", "Content-Length": payload.length,
        "Content-Security-Policy": "connect-src 'self' blob: data:",
        ...(gzip ? { "Content-Encoding": "gzip" } : {}),
      };
      if (link) link(res, headers, payload);
      else res.writeHead(200, headers).end(payload);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { url: "http://127.0.0.1:" + server.address().port, close() { server.closeAllConnections(); server.close(); } };
}
