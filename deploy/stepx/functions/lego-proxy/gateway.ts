// Recognition gateway: one task API for the web app, two backends behind it.
//   local: the home recogniser (api/remote_service.py) through its HTTPS tunnel, preferred when online;
//   lego:  the hosted lego-moc skill API (https://lego.groundrl.com/skill/v1), the fallback.
// Pure logic with injected fetch and storage, so it runs under `deno test` without a platform.
import { COLOURS, PARTS } from "./catalog.ts";

export type Backend = "local" | "lego";
export type Status = "queued" | "starting" | "recognizing" | "done" | "failed";

export interface Task {
  id: string;
  sha256: string;
  backend: Backend;
  upstream_id: string;
  status: Status;
  width: number;
  height: number;
  recognition?: unknown;
  code?: string;
  created_at: string;
}

export interface Store {
  findBySha(sha256: string): Promise<Task | null>;
  get(id: string): Promise<Task | null>;
  insert(task: Task): Promise<void>;
  update(id: string, patch: Partial<Task>): Promise<void>;
  legoTasksSince(iso: string): Promise<number>;
  legoUser(): Promise<string | null>;
  saveLegoUser(id: string): Promise<void>;
  /** Address the home computer registered most recently (a quick tunnel changes on restart). */
  localUrl(): Promise<string | null>;
  saveLocalUrl(url: string): Promise<void>;
}

function timingSafeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export interface Config {
  backends: Backend[];
  localUrl?: string;
  localToken?: string;
  legoUrl: string;
  legoDailyLimit: number;
  localHealthMs: number;
}

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}

const MESSAGES: Record<string, string> = {
  quota: "今天的云端识别次数用完了",
  bad_image: "这张照片打不开，换一张试试",
  too_large: "照片太大了（超过 12 MB）",
  expired: "识别记录过期了，请重新发送照片",
  no_backend: "现在没有可用的识别服务",
  local_offline: "家里的识别电脑没有响应",
  upstream: "识别服务出错了，请再试一次",
  bad_task: "任务号无效",
};

export const fail = (status: number, code: string, detail?: string): Reply =>
  ({ status, body: { status: "failed", code, error: MESSAGES[code] ?? MESSAGES.upstream, ...(detail ? { detail } : {}) } });

async function sha256(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
}

function newId(): string {
  return "g" + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
}

/** Midnight in Shanghai, as an ISO timestamp, for the daily lego budget. */
export function shanghaiDayStart(now = new Date()): string {
  const local = new Date(now.getTime() + 8 * 3600_000);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - 8 * 3600_000).toISOString();
}

// ---------------------------------------------------------------- lego-moc piece mapping

const BY_LDRAW = new Map<string, string>();
for (const [id, ldraw] of Object.entries(PARTS)) { BY_LDRAW.set(id, id); BY_LDRAW.set(ldraw, id); }
const PALETTE = Object.entries(COLOURS).map(([code, hex]) => ({ code: Number(code), rgb: hexRgb(hex) }));

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

function nearestColour(hex?: string): number {
  if (!hex || !/^#?[\da-f]{6}$/i.test(hex)) return 71;
  const [r, g, b] = hexRgb(hex);
  let best = PALETTE[0], bestD = Infinity;
  for (const c of PALETTE) {
    const d = (c.rgb[0] - r) ** 2 * 0.3 + (c.rgb[1] - g) ** 2 * 0.59 + (c.rgb[2] - b) ** 2 * 0.11;
    if (d < bestD) { best = c; bestD = d; }
  }
  return best.code;
}

const catalogPart = (ldraw?: string | null) => ldraw ? BY_LDRAW.get(String(ldraw).replace(/\.dat$/, "")) : undefined;

interface LegoPiece {
  index?: number;
  accepted?: boolean;
  low_confidence?: boolean;
  score?: number;
  ldraw_part?: string | null;
  ldraw_color?: number | null;
  color_hex?: string;
  color_score?: number;
  bbox?: [number, number, number, number];
  candidates?: { ldraw_part?: string | null; score?: number }[];
}

/** lego-moc pieces → Save Brick detections. Only parts of the app's catalogue can be built with. */
export function mapLegoTask(task: { pieces?: LegoPiece[]; notice?: { code?: string } | null }, width: number, height: number) {
  const detections = [];
  for (const [i, piece] of (task.pieces ?? []).entries()) {
    if (!piece.bbox || piece.bbox.length !== 4) continue;
    const ranked = [{ ldraw_part: piece.ldraw_part, score: piece.score }, ...(piece.candidates ?? [])];
    const candidates: { part: string; score: number }[] = [];
    for (const c of ranked) {
      const part = catalogPart(c.ldraw_part);
      if (part && !candidates.some(x => x.part === part)) candidates.push({ part, score: Number(c.score ?? 0) });
    }
    if (!candidates.length) continue;
    candidates.sort((a, b) => b.score - a.score);
    const [x, y, w, h] = piece.bbox.map(Number);
    const colour = piece.ldraw_color != null && String(piece.ldraw_color) in COLOURS ? Number(piece.ldraw_color) : nearestColour(piece.color_hex);
    const top = candidates[0];
    const sameAsService = catalogPart(piece.ldraw_part) === top.part;
    detections.push({
      id: `p${piece.index ?? i + 1}`,
      bbox: [x, y, w, h],
      polygon: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
      part: top.part,
      colour,
      colour_candidates: [{ colour, score: Number(piece.color_score ?? 0.5) }],
      candidates: candidates.slice(0, 5),
      confidence: top.score,
      uncertain: !(piece.accepted === true && piece.low_confidence !== true && sameAsService),
    });
  }
  const pile = task.notice?.code === "pile_photo";
  return {
    image: { width, height },
    detections: detections.slice(0, 300),
    crowded: pile,
    ...(pile ? { quality: "low", quality_reasons: ["dense_pile"] } : {}),
    version: "lego-moc-2.1",
  };
}

const LEGO_STATUS: Record<string, Status> = {
  queued: "queued", starting_gpu: "starting", segmenting: "recognizing", recognizing: "recognizing",
  rendering: "recognizing", done: "done", failed: "failed",
};

// ---------------------------------------------------------------- gateway

export class Gateway {
  constructor(private cfg: Config, private store: Store, private http: typeof fetch = fetch) {}

  private async localBase(): Promise<string | undefined> {
    return (await this.store.localUrl()) ?? this.cfg.localUrl;
  }

  private async localOnline(): Promise<boolean> {
    const base = await this.localBase();
    if (!base || !this.cfg.localToken) return false;
    try {
      const r = await this.http(`${base}/v1/health`, { signal: AbortSignal.timeout(this.cfg.localHealthMs) });
      return r.ok && (await r.json()).ok === true;
    } catch {
      return false;
    }
  }

  /** The home computer announces its current https address, authenticated with the shared token. */
  async register(token: string | null, url: string | null): Promise<Reply> {
    const expected = this.cfg.localToken ?? "";
    if (!expected || !token || !timingSafeEqual(token, expected)) return { status: 401, body: { ok: false } };
    if (!url || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) return { status: 400, body: { ok: false, error: "url must be https://host" } };
    await this.store.saveLocalUrl(url);
    return { status: 200, body: { ok: true, local_online: await this.localOnline() } };
  }

  private localHeaders() { return { Authorization: `Bearer ${this.cfg.localToken}` }; }

  private async legoUser(): Promise<string> {
    const known = await this.store.legoUser();
    if (known) return known;
    const r = await this.http(`${this.cfg.legoUrl}/users`, { method: "POST" });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || typeof body.user_id !== "string") throw new Error(`lego user: HTTP ${r.status}`);
    await this.store.saveLegoUser(body.user_id);
    return body.user_id;
  }

  private progress(task: Task, extra: Record<string, unknown> = {}): Reply {
    const body: Record<string, unknown> = { task_id: task.id, status: task.status, backend: task.backend, ...extra };
    if (task.status === "done") body.recognition = task.recognition;
    if (task.status === "failed") Object.assign(body, fail(200, task.code ?? "upstream").body, { task_id: task.id, backend: task.backend });
    return { status: 200, body };
  }

  async submit(photo: Uint8Array<ArrayBuffer>, width: number, height: number): Promise<Reply> {
    if (!photo.length) return fail(400, "bad_image");
    if (photo.length > 12 * 1024 * 1024) return fail(413, "too_large");
    const digest = await sha256(photo);
    const known = await this.store.findBySha(digest);
    if (known && known.status !== "failed") return this.progress(known, { cached: true });

    const errors: string[] = [];
    for (const backend of this.cfg.backends) {
      try {
        if (backend === "local") {
          if (!(await this.localOnline())) { errors.push("local: offline"); continue; }
          const form = new FormData();
          form.append("image", new Blob([photo], { type: "image/jpeg" }), "photo.jpg");
          const r = await this.http(`${await this.localBase()}/v1/tasks`, { method: "POST", body: form, headers: this.localHeaders() });
          const body = await r.json().catch(() => ({}));
          if (!r.ok || !body.task_id) { errors.push(`local: HTTP ${r.status}`); if (r.status === 400) return fail(400, "bad_image"); continue; }
          return this.create(digest, "local", body.task_id, width, height, body.status === "done" ? "done" : "queued",
            body.status === "done" ? body.recognition : undefined, { queue_ahead: body.queue_ahead, eta_s: body.eta_s });
        }
        if (await this.store.legoTasksSince(shanghaiDayStart()) >= this.cfg.legoDailyLimit) { errors.push("lego: quota"); continue; }
        const user = await this.legoUser();
        const form = new FormData();
        form.append("photos", new Blob([photo], { type: "image/jpeg" }), `${digest.slice(0, 16)}.jpg`);
        const r = await this.http(`${this.cfg.legoUrl}/scans`, { method: "POST", body: form, headers: { "X-Lego-User": user } });
        const body = await r.json().catch(() => ({}));
        const accepted = body.tasks?.[0]?.task_id;
        const duplicate = (body.rejected ?? []).find((x: { code?: string; task_id?: string }) => x.code === "duplicate_photo" && x.task_id);
        const upstream = accepted ?? duplicate?.task_id;
        if (!r.ok && !upstream) {
          errors.push(`lego: HTTP ${r.status} ${body?.error?.code ?? ""}`);
          if (r.status === 400 && !duplicate) return fail(400, "bad_image");
          continue;
        }
        if (!upstream) { errors.push("lego: no task"); continue; }
        return this.create(digest, "lego", upstream, width, height, "queued", undefined,
          { queue_ahead: body.queue_ahead, eta_s: body.eta_s });
      } catch (e) {
        errors.push(`${backend}: ${e instanceof Error ? e.message : e}`);
      }
    }
    const quota = errors.includes("lego: quota");
    return fail(503, quota ? "quota" : "no_backend", errors.join("; "));
  }

  private async create(sha: string, backend: Backend, upstream: string, width: number, height: number,
    status: Status, recognition: unknown, extra: Record<string, unknown>): Promise<Reply> {
    const task: Task = { id: newId(), sha256: sha, backend, upstream_id: upstream, status, width, height, recognition, created_at: new Date().toISOString() };
    await this.store.insert(task);
    return this.progress(task, { cached: false, ...extra });
  }

  async poll(id: string): Promise<Reply> {
    if (!/^g[0-9a-z]{6,40}$/.test(id)) return fail(400, "bad_task");
    const task = await this.store.get(id);
    if (!task) return fail(404, "expired");
    if (task.status === "done" || task.status === "failed") return this.progress(task);
    try {
      if (task.backend === "local") {
        const r = await this.http(`${await this.localBase()}/v1/tasks/${encodeURIComponent(task.upstream_id)}`, { headers: this.localHeaders() });
        if (r.status === 404) return this.finish(task, "failed", undefined, "expired");
        if (!r.ok) return this.progress(task, { warning: "local_unreachable" });
        const body = await r.json();
        if (body.status === "done") return this.finish(task, "done", body.recognition);
        if (body.status === "failed") return this.finish(task, "failed", undefined, body.code ?? "upstream");
        return this.progress({ ...task, status: body.status === "recognizing" ? "recognizing" : "queued" }, { queue_ahead: body.queue_ahead, eta_s: body.eta_s });
      }
      const user = await this.legoUser();
      const r = await this.http(`${this.cfg.legoUrl}/tasks/${encodeURIComponent(task.upstream_id)}`, { headers: { "X-Lego-User": user } });
      if (r.status === 404) return this.finish(task, "failed", undefined, "expired");
      if (!r.ok) return this.progress(task, { warning: "lego_unreachable" });
      const body = await r.json();
      const status = LEGO_STATUS[body.status] ?? "recognizing";
      if (status === "done") return this.finish(task, "done", mapLegoTask(body, task.width, task.height));
      if (status === "failed") return this.finish(task, "failed", undefined, "upstream");
      return this.progress({ ...task, status }, { queue_ahead: body.queue_ahead, eta_s: body.eta_s, progress: body.progress ?? null });
    } catch {
      return this.progress(task, { warning: `${task.backend}_unreachable` });
    }
  }

  private async finish(task: Task, status: Status, recognition?: unknown, code?: string): Promise<Reply> {
    const patch: Partial<Task> = { status, recognition, code };
    await this.store.update(task.id, patch);
    return this.progress({ ...task, ...patch });
  }

  async health(): Promise<Reply> {
    const local = await this.localOnline();
    const used = await this.store.legoTasksSince(shanghaiDayStart());
    return { status: 200, body: { ok: true, backends: this.cfg.backends, local_online: local, lego_used_today: used, lego_daily_limit: this.cfg.legoDailyLimit } };
  }
}

export class MemoryStore implements Store {
  tasks = new Map<string, Task>();
  user: string | null = null;
  async findBySha(sha: string) { return [...this.tasks.values()].reverse().find(t => t.sha256 === sha) ?? null; }
  async get(id: string) { return this.tasks.get(id) ?? null; }
  async insert(task: Task) { this.tasks.set(task.id, task); }
  async update(id: string, patch: Partial<Task>) { const t = this.tasks.get(id); if (t) this.tasks.set(id, { ...t, ...patch }); }
  async legoTasksSince(iso: string) { return [...this.tasks.values()].filter(t => t.backend === "lego" && t.created_at >= iso).length; }
  async legoUser() { return this.user; }
  async saveLegoUser(id: string) { this.user = id; }
  home: string | null = null;
  async localUrl() { return this.home; }
  async saveLocalUrl(url: string) { this.home = url; }
}
