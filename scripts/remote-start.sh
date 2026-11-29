#!/usr/bin/env bash
# Make this computer the home recogniser for the hosted web app.
#   1. starts the task service (api/remote_service.py, port 8274) in front of the recogniser on 8273;
#   2. opens a Cloudflare quick tunnel (https://*.trycloudflare.com) to it;
#   3. tells the gateway the tunnel address (POST ?register), so phones anywhere reach this computer.
# The recogniser itself (8273, `./dev.sh` or `uvicorn api.server:app`) must already be running.
#
# One-time setup:   brew install cloudflared
# Secrets (outside the repository):
#   ~/.savebrick/remote-token   random token, created on first run; put the same value in the
#                               gateway secret LOCAL_BACKEND_TOKEN
#   ~/.savebrick/gateway-url    the gateway function URL, e.g. https://…/functions/v1/<prefix>-lego-proxy
#                               (or SAVEBRICK_GATEWAY_URL)
#   ~/.savebrick/gateway-key    optional: the platform's public anon key, if its gateway requires one
# Stop with Ctrl-C; the tunnel and the task service stop with it.
set -euo pipefail
cd "$(dirname "$0")/.."
home="$HOME/.savebrick"
mkdir -p "$home" && chmod 700 "$home"
[[ -s "$home/remote-token" ]] || python3 -c "import secrets; print(secrets.token_urlsafe(32))" > "$home/remote-token"
chmod 600 "$home/remote-token"
token=$(<"$home/remote-token")
port=${SAVEBRICK_REMOTE_PORT:-8274}
logs=${TMPDIR:-/tmp}/savebrick-remote
mkdir -p "$logs"

curl -fsS -m 5 "${SAVEBRICK_RECOGNIZER_URL:-http://127.0.0.1:8273}/health" >/dev/null \
  || { echo "识别服务（8273）没有运行。先运行 ./dev.sh 或 uvicorn api.server:app --port 8273" >&2; exit 1; }
command -v cloudflared >/dev/null || { echo "缺少 cloudflared：brew install cloudflared" >&2; exit 1; }

# Stops the task service (if started here), the tunnel and the pending sleep.
cleanup() { jobs -p | xargs kill 2>/dev/null; true; }
trap cleanup EXIT
trap 'exit 130' INT TERM

if ! curl -fsS -m 2 "http://127.0.0.1:$port/v1/health" >/dev/null 2>&1; then
  # shellcheck disable=SC1091
  source env.sh >/dev/null 2>&1 || true
  SAVEBRICK_REMOTE_TOKEN="$token" uv run --frozen uvicorn api.remote_service:app --host 127.0.0.1 --port "$port" \
    >"$logs/service.log" 2>&1 &
  for _ in $(seq 30); do curl -fsS -m 2 "http://127.0.0.1:$port/v1/health" >/dev/null 2>&1 && break; sleep 1; done
fi

cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$port" >"$logs/tunnel.log" 2>&1 &
tunnel=$!
# Wait for the address and a live edge connection. Do not curl the address from here: a local proxy
# with fake-IP DNS can make a brand-new trycloudflare name unreachable from this machine only.
url=""
for _ in $(seq 60); do
  url=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$logs/tunnel.log" | head -1 || true)
  [[ -n "$url" ]] && grep -q "Registered tunnel connection" "$logs/tunnel.log" && break
  kill -0 "$tunnel" 2>/dev/null || break
  sleep 1
done
[[ -n "$url" ]] && kill -0 "$tunnel" 2>/dev/null || { echo "隧道没有建立，见 $logs/tunnel.log" >&2; exit 1; }
echo "$url" > "$home/tunnel-url"
echo "外网地址：$url"

gw=${SAVEBRICK_GATEWAY_URL:-}
[[ -z "$gw" && -s "$home/gateway-url" ]] && gw=$(<"$home/gateway-url")
register() {
  [[ -n "$gw" ]] || { echo "没有 ~/.savebrick/gateway-url，跳过登记（把上面的地址填进网关密钥 LOCAL_BACKEND_URL）"; return; }
  local key args=()
  if [[ -s "$home/gateway-key" ]]; then key=$(<"$home/gateway-key"); args=(-H "apikey: $key" -H "Authorization: Bearer $key"); fi
  local reply
  if reply=$(curl -fsS -m 20 -X POST ${args[@]+"${args[@]}"} -H "x-savebrick-token: $token" \
      -H "Content-Type: application/json" --data "{\"url\":\"$url\"}" "$gw?register=1"); then
    # The gateway checks the address from the internet, which is the view that matters.
    if [[ "$reply" == *'"local_online":true'* ]]; then echo "$(date +%T) 已登记到网关，网关能连到这台电脑"; wait_s=600; return; fi
    echo "$(date +%T) 已登记，但网关暂时连不到这台电脑（新地址可能要等一两分钟），1 分钟后再试" >&2
  else
    echo "$(date +%T) 登记失败，1 分钟后重试" >&2
  fi
  wait_s=60
}
register
echo "家里的电脑已作为识别服务器上线。按 Ctrl-C 停止。"
# Re-register every 10 minutes (1 minute after a failure): the gateway may have been redeployed
# with an empty settings table.
wait_s=${wait_s:-600}
while sleep "$wait_s" & wait $!; do
  kill -0 "$tunnel" 2>/dev/null || { echo "隧道进程退出了，见 $logs/tunnel.log" >&2; exit 1; }
  register
done
