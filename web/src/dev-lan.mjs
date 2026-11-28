// Keep the loopback-only development command available alongside the opt-in Wi-Fi preview.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const addresses = [...new Set(Object.values(networkInterfaces()).flat()
  .filter(info => info && !info.internal && info.family === "IPv4" && !info.address.startsWith("169.254."))
  .map(info => info.address))];
if (!addresses.length) {
  console.error("没有找到局域网 IPv4 地址。请连接 Wi-Fi 或网线后重试。");
  process.exit(1);
}

function available(host, port) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", error => error.code === "EADDRINUSE" ? resolve(false) : reject(error));
    probe.listen(port, host, () => probe.close(() => resolve(true)));
  });
}
async function canBind(host) {
  return (await available(host, 5273)) && (await available(host, 8273));
}

let host = "0.0.0.0";
if (!(await canBind(host))) {
  host = "";
  for (const address of addresses) {
    if (await canBind(address)) { host = address; break; }
  }
  if (!host) {
    console.error("网页端口 5273 或识别端口 8273 已被占用。请检查已启动的服务。");
    process.exit(1);
  }
}
const reachable = host === "0.0.0.0" ? addresses : [host];
const origins = reachable.map(ip => `http://${ip}:5273`);
const env = { ...process.env, SAVEBRICK_LAN_ORIGINS: origins.join(",") };
const vite = fileURLToPath(new URL("../../node_modules/vite/bin/vite.js", import.meta.url));
const processes = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of processes) {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try { process.kill(-child.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
    }
  }
}
function run(command, args) {
  const child = spawn(command, args, { cwd: root, env, stdio: "inherit", detached: true });
  processes.push(child);
  child.once("error", error => { console.error(error.message); stop(1); });
  child.once("exit", code => stop(code ?? 1));
}

process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));
console.log(`手机和电脑接入同一 Wi-Fi，打开：\n${origins.join("\n")}\nCtrl+C 停止本次局域网服务。`);
run("bash", ["-c", 'source ./env.sh && exec uv run --frozen uvicorn api.server:app --host "$1" --port 8273', "lan-api", host]);
run(process.execPath, [vite, "--config", "web/vite.config.ts", "--host", host, "--port", "5273", "--strictPort"]);
