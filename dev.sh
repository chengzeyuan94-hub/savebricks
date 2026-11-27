#!/usr/bin/env bash
# 一键启动：识别服务 (http://127.0.0.1:8273) + 网页 (http://localhost:5273)
set -euo pipefail
cd "$(dirname "$0")"
source ./env.sh

if [ ! -d node_modules ]; then echo "[dev] 安装前端依赖 (pnpm install)…"; pnpm install --frozen-lockfile --store-dir "$PINSHA_PNPM_STORE"; fi
if [ ! -d .venv ]; then echo "[dev] 安装 Python 依赖 (uv sync)…"; uv sync --frozen; fi
if [ ! -d "$HF_HOME/hub/models--facebook--sam2.1-hiera-small" ]; then
  echo "[dev] 首次运行：下载识别模型权重（约 0.6 GB，存到 weights/）…"; uv run --frozen python -m api.fetch_weights
fi
if [ ! -f web/public/library/index.json ] || [ "${REBUILD_LIBRARY:-0}" = 1 ]; then
  echo "[dev] 编译模型库…"; npx tsx tools/build-library.ts
fi

pids=()
cleanup() { echo "[dev] 正在停止…"; for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; wait 2>/dev/null || true; }
trap cleanup EXIT INT TERM

echo "[dev] 启动识别服务 :8273"
uv run --frozen uvicorn api.server:app --host 127.0.0.1 --port 8273 &
pids+=($!)
echo "[dev] 启动网页 :5273"
npx vite --config web/vite.config.ts --port 5273 --strictPort &
pids+=($!)

echo "[dev] 打开 http://localhost:5273 （首次识别需要加载模型，约 10–30 秒）"
# bash 3.2 (macOS) has no `wait -n`: poll until one process exits
while kill -0 "${pids[0]}" 2>/dev/null && kill -0 "${pids[1]}" 2>/dev/null; do sleep 1; done
echo "[dev] 有一个服务退出了"
