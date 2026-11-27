import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");

export default defineConfig({
  root: here,
  plugins: [react()],
  resolve: {
    alias: { "@core": path.join(repo, "core") },
  },
  server: {
    port: 5273,
    strictPort: true,
    host: "127.0.0.1",
    fs: { allow: [repo] },
  },
  preview: { port: 5273, strictPort: true, host: "127.0.0.1" },
  build: { outDir: path.join(here, "dist"), emptyOutDir: true },
});
