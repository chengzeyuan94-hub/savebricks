import { defineConfig } from "@playwright/test";

// pnpm e2e → every spec (mock + real + robust); pnpm e2e:real → real.spec.ts + robust.spec.ts.
// Both servers are started when not already running (reuseExistingServer) and stopped afterwards.
// `playwright test -c e2e e2e/mock.spec.ts` needs no recognition API: do not start it then
const args = process.argv.slice(2);
const requestedReal = args.some(a => a.includes("real.spec") || a.includes("robust.spec"));
if (process.env.SAVEBRICK_MOCK_PORT && requestedReal) throw new Error("SAVEBRICK_MOCK_PORT only supports mock.spec.ts.");
// Worker processes import this config without the runner's spec argument. Use the
// private-port setting in both processes so every project gets the same URL and browser.
const mockOnly = !!process.env.SAVEBRICK_MOCK_PORT || (args.some(a => a.includes("mock.spec")) && !requestedReal);

// An isolated mock run uses the production build, software WebGL, and no recognition server.
const privatePort = mockOnly && process.env.SAVEBRICK_MOCK_PORT ? Number(process.env.SAVEBRICK_MOCK_PORT) : undefined;
if (privatePort !== undefined && (!Number.isInteger(privatePort) || privatePort < 1024 || privatePort > 65535 || [5273, 8273].includes(privatePort))) {
  throw new Error("Choose an unused dedicated port for SAVEBRICK_MOCK_PORT.");
}
const webURL = `http://127.0.0.1:${privatePort ?? 5273}`;
const chrome = {
  channel: "chrome",
  ...(privatePort && { launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-rasterization"] } }),
};

const api = {
  command: "source env.sh && uv run uvicorn api.server:app --host 127.0.0.1 --port 8273",
  cwd: "..",
  url: "http://127.0.0.1:8273/health",
  reuseExistingServer: true,
  timeout: 180_000,
  stdout: "ignore" as const,
  stderr: "pipe" as const,
};

export default defineConfig({
  testDir: ".",
  testMatch: privatePort ? /mock\.spec\.ts/ : /.*\.spec\.ts/,
  timeout: 300_000,
  outputDir: "../test-results",
  reporter: [["list"]],
  // the recogniser handles one image at a time; run tests one after another
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: webURL,
    headless: true,
    locale: "zh-CN",
  },
  projects: [
    { name: "mobile", use: { ...chrome, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { ...chrome, viewport: privatePort ? { width: 1280, height: 800 } : { width: 1366, height: 900 } } },
    ...(privatePort ? [{
      name: "iphone-webkit", use: {
        browserName: "webkit" as const,
        viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      },
    }] : []),
  ],
  webServer: [
    ...(mockOnly ? [] : [api]),
    {
      command: privatePort ? `npx vite preview --config web/vite.config.ts --host 127.0.0.1 --strictPort --port ${privatePort}` : "npx vite --config web/vite.config.ts",
      cwd: "..",
      url: webURL,
      reuseExistingServer: !privatePort,
      timeout: 60_000,
    },
  ],
});
