import { defineConfig } from "@playwright/test";

// pnpm e2e → every spec (mock + real + robust); pnpm e2e:real → real.spec.ts + robust.spec.ts.
// Both servers are started when not already running (reuseExistingServer) and stopped afterwards.
// `playwright test -c e2e e2e/mock.spec.ts` needs no recognition API: do not start it then
const args = process.argv.slice(2);
const mockOnly = args.some((a) => a.includes("mock.spec")) && !args.some((a) => a.includes("real.spec") || a.includes("robust.spec"));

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
  testMatch: /.*\.spec\.ts/,
  timeout: 300_000,
  outputDir: "../test-results",
  reporter: [["list"]],
  // the recogniser handles one image at a time; run tests one after another
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: "http://127.0.0.1:5273",
    channel: "chrome",
    headless: true,
    locale: "zh-CN",
  },
  projects: [
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { viewport: { width: 1366, height: 900 } } },
  ],
  webServer: [
    ...(mockOnly ? [] : [api]),
    {
      command: "npx vite --config web/vite.config.ts",
      cwd: "..",
      url: "http://127.0.0.1:5273",
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
