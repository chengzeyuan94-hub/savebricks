// Asynchronous recognition through the hosted gateway (deploy/stepx). The gateway picks the home
// recogniser when it is online and falls back to the hosted lego-moc service; both answer with the
// same Recognition JSON. A task id lets a reload, a locked phone or a retry continue the same task.
import type { Recognition } from "./types";

export type RecognitionMode = "direct" | "gateway";
export type TaskStatus = "queued" | "starting" | "recognizing" | "done" | "failed";

export interface TaskProgress {
  status: TaskStatus;
  backend?: "local" | "lego";
  queue_ahead?: number;
  eta_s?: number | null;
  progress?: { done: number; total: number } | null;
}

interface TaskReply extends TaskProgress {
  task_id?: string;
  recognition?: Recognition;
  error?: string;
  code?: string;
  detail?: string;
}

const env = import.meta.env as Record<string, string | undefined>;
let config = {
  mode: (env.VITE_RECOGNITION === "gateway" || (!env.VITE_RECOGNITION && env.VITE_GATEWAY_URL) ? "gateway" : "direct") as RecognitionMode,
  url: env.VITE_GATEWAY_URL ?? "",
  key: env.VITE_GATEWAY_KEY ?? "",
  pollMs: 4000,
  /** Network silence tolerated before the page reports the gateway as unreachable. */
  offlineMs: 180_000,
};

export function recognitionMode(): RecognitionMode { return config.mode; }
export function gatewayHost(): string {
  try { return new URL(config.url).host; } catch { return config.url; }
}
/** Tests and previews only. */
export function configureRecognition(patch: Partial<typeof config>) { config = { ...config, ...patch }; }

export class GatewayError extends Error {
  constructor(public kind: "offline" | "server" | "aborted", message: string, public detail?: string,
    /** The task is gone or failed: a retry must upload the photo again. */
    public resubmit = false) {
    super(message);
  }
}

const FAILURES: Record<string, [string, string?]> = {
  quota: ["今天的云端识别次数用完了", "打开家里的识别电脑就能继续识别，或者明天再试。"],
  local_offline: ["家里的识别电脑没有响应", "请确认电脑开着、识别服务在运行，然后点重试。"],
  bad_image: ["这张照片打不开", "换一张照片试试。"],
  too_large: ["照片太大了", "换一张小一点的照片试试。"],
  expired: ["识别记录过期了", "点重试会重新发送这张照片。"],
  no_backend: ["现在没有可用的识别服务", "家里的电脑没开，云端识别也暂时不可用，请稍后再试。"],
};

export function failureMessage(code?: string, fallback?: string): GatewayError {
  const [message, detail] = FAILURES[code ?? ""] ?? ["识别服务出错了", fallback ? `原因：${fallback}` : "请稍后再试一次。"];
  return new GatewayError("server", message, detail, true);
}

function headers(): Record<string, string> {
  return config.key ? { apikey: config.key, Authorization: `Bearer ${config.key}` } : {};
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new GatewayError("aborted", "已取消"));
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); reject(new GatewayError("aborted", "已取消")); }, { once: true });
  });
}

async function call(input: string, init: RequestInit, signal: AbortSignal): Promise<{ status: number; body: TaskReply | null }> {
  const response = await fetch(input, { ...init, signal, headers: { ...headers(), ...(init.headers ?? {}) } });
  return { status: response.status, body: await response.json().catch(() => null) as TaskReply | null };
}

export interface GatewayOptions {
  taskId?: string;
  onTask?: (taskId: string | undefined) => void;
  onProgress?: (progress: TaskProgress) => void;
}

/** Submit (or continue) one photo and resolve with its recognition. */
export async function recognizeViaGateway(image: Blob, size: { width: number; height: number }, signal: AbortSignal,
  { taskId, onTask, onProgress }: GatewayOptions = {}): Promise<Recognition> {
  let lastContact = Date.now();
  const offline = () => new GatewayError("offline", "连不上识别服务",
    `连接地址：${gatewayHost()}。请检查手机网络，然后点重试，会接着等刚才那张照片的结果。`);
  const query = `&width=${size.width}&height=${size.height}`;

  while (!taskId) {
    const form = new FormData();
    form.append("image", image, "photo.jpg");
    form.append("width", String(size.width));
    form.append("height", String(size.height));
    try {
      const { status, body } = await call(config.url, { method: "POST", body: form }, signal);
      if (status >= 400 || !body?.task_id) throw failureMessage(body?.code, body?.error);
      taskId = body.task_id;
      onTask?.(taskId);
      if (body.status === "done" && body.recognition) return body.recognition;
      onProgress?.({ status: body.status ?? "queued", backend: body.backend, queue_ahead: body.queue_ahead, eta_s: body.eta_s });
    } catch (e) {
      if (e instanceof GatewayError) throw e;
      if (signal.aborted) throw new GatewayError("aborted", "已取消");
      throw offline();
    }
  }

  let lastTick = Date.now();
  for (;;) {
    // A locked phone suspends timers. Silence while suspended is not the gateway's fault.
    if (Date.now() - lastTick > 30_000) lastContact = Date.now();
    lastTick = Date.now();
    let reply: { status: number; body: TaskReply | null } | undefined;
    try {
      reply = await call(`${config.url}?task_id=${encodeURIComponent(taskId)}${query}`, {}, signal);
    } catch (e) {
      if (signal.aborted) throw new GatewayError("aborted", "已取消");
      if (Date.now() - lastContact > config.offlineMs) throw offline();
    }
    if (reply) {
      const { status, body } = reply;
      if (status === 404 || (status >= 400 && body?.code)) { onTask?.(undefined); throw failureMessage(body?.code ?? "expired", body?.error); }
      if (status >= 500 || !body) {
        if (Date.now() - lastContact > config.offlineMs) throw offline();
      } else {
        lastContact = Date.now();
        if (body.status === "done" && body.recognition) return body.recognition;
        if (body.status === "failed") { onTask?.(undefined); throw failureMessage(body.code, body.error); }
        onProgress?.({ status: body.status, backend: body.backend, queue_ahead: body.queue_ahead, eta_s: body.eta_s, progress: body.progress });
      }
    }
    await sleep(config.pollMs, signal);
  }
}

/** One short sentence for the waiting screen. */
export function progressText(p?: TaskProgress): string {
  if (!p) return "正在上传照片…";
  if (p.status === "queued") return p.queue_ahead ? `排队中，前面还有 ${p.queue_ahead} 张照片` : "马上开始识别…";
  if (p.status === "starting") return "正在启动云端识别服务器，第一次大约要 2–3 分钟";
  if (p.status === "recognizing" && p.progress?.total) return `正在认零件 ${p.progress.done}/${p.progress.total}`;
  return "正在找零件…";
}

export function backendText(p?: TaskProgress): string | undefined {
  if (p?.backend === "local") return "用家里的电脑识别";
  if (p?.backend === "lego") return "用云端识别服务（lego.groundrl.com）";
  return undefined;
}

export function etaText(p?: TaskProgress): string | undefined {
  const eta = p?.eta_s;
  if (!eta || eta <= 0) return undefined;
  return eta < 60 ? `大约还要 ${Math.max(5, Math.round(eta / 5) * 5)} 秒` : `大约还要 ${Math.ceil(eta / 60)} 分钟`;
}
