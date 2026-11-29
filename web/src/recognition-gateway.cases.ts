import { afterEach, describe, expect, it, vi } from "vitest";
import { configureRecognition, GatewayError, progressText, recognizeViaGateway } from "./recognition-gateway";

const image = new Blob(["jpeg"], { type: "image/jpeg" });
const size = { width: 40, height: 30 };
const recognition = { image: size, detections: [], crowded: false, version: "lego-moc-2.1" };

function serve(replies: (url: string, init?: RequestInit) => unknown) {
  const calls: { url: string; method: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? "GET" });
    const reply = replies(String(input), init);
    if (reply instanceof Error) throw reply;
    const [status, body] = Array.isArray(reply) ? reply : [200, reply];
    return new Response(JSON.stringify(body), { status });
  }));
  return calls;
}

describe("recognition gateway", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  configureRecognition({ mode: "gateway", url: "https://gw/fn", key: "anon", pollMs: 1, offlineMs: 50 });

  it("uploads once, reports progress, returns the result and remembers the task", async () => {
    let polls = 0;
    const calls = serve((_url, init) => init?.method === "POST" ? { task_id: "g1", status: "queued", backend: "lego", eta_s: 140 }
      : ++polls < 3 ? { status: polls === 1 ? "starting" : "recognizing", backend: "lego", progress: { done: 9, total: 20 } } : { status: "done", recognition });
    const tasks: (string | undefined)[] = [];
    const progress: string[] = [];
    const result = await recognizeViaGateway(image, size, new AbortController().signal, { onTask: t => tasks.push(t), onProgress: p => progress.push(progressText(p)) });
    expect(result).toEqual(recognition);
    expect(calls.filter(c => c.method === "POST")).toHaveLength(1);
    expect(tasks).toEqual(["g1"]);
    expect(progress).toContain("正在启动云端识别服务器，第一次大约要 2–3 分钟");
    expect(progress).toContain("正在认零件 9/20");
    expect(calls[1].url).toBe("https://gw/fn?task_id=g1&width=40&height=30");
  });

  it("continues an existing task without uploading again", async () => {
    const calls = serve(() => ({ status: "done", recognition }));
    await recognizeViaGateway(image, size, new AbortController().signal, { taskId: "g7" });
    expect(calls.map(c => c.method)).toEqual(["GET"]);
  });

  it("returns a cached result straight from the upload", async () => {
    const calls = serve(() => ({ task_id: "g2", status: "done", cached: true, recognition }));
    expect(await recognizeViaGateway(image, size, new AbortController().signal)).toEqual(recognition);
    expect(calls).toHaveLength(1);
  });

  it("explains failures in Chinese and asks for a fresh upload", async () => {
    serve((_url, init) => init?.method === "POST" ? [503, { status: "failed", code: "quota", error: "x" }] : {});
    const error = await recognizeViaGateway(image, size, new AbortController().signal).catch(e => e);
    expect(error).toBeInstanceOf(GatewayError);
    expect(error.message).toBe("今天的云端识别次数用完了");
    expect(error.resubmit).toBe(true);

    const forgotten: (string | undefined)[] = [];
    serve(() => ({ status: "failed", code: "bad_image", error: "x" }));
    const failed = await recognizeViaGateway(image, size, new AbortController().signal, { taskId: "g3", onTask: t => forgotten.push(t) }).catch(e => e);
    expect(failed.message).toBe("这张照片打不开");
    expect(forgotten).toEqual([undefined]);
  });

  it("keeps the task when the network drops, so a retry can continue it", async () => {
    serve(() => new TypeError("network down"));
    const tasks: (string | undefined)[] = [];
    const error = await recognizeViaGateway(image, size, new AbortController().signal, { taskId: "g4", onTask: t => tasks.push(t) }).catch(e => e);
    expect(error.kind).toBe("offline");
    expect(error.resubmit).toBe(false);
    expect(error.detail).toContain("gw");
    expect(tasks).toEqual([]);
  });

  it("an expired task asks for a fresh upload", async () => {
    serve(() => [404, { status: "failed", code: "expired" }]);
    const error = await recognizeViaGateway(image, size, new AbortController().signal, { taskId: "g5" }).catch(e => e);
    expect(error.message).toBe("识别记录过期了");
    expect(error.resubmit).toBe(true);
  });

  it("stops when the user cancels", async () => {
    serve(() => ({ status: "queued" }));
    const controller = new AbortController();
    const pending = recognizeViaGateway(image, size, controller.signal, { taskId: "g6" });
    controller.abort();
    expect((await pending.catch(e => e)).kind).toBe("aborted");
  });
});
