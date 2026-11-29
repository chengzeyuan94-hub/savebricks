// deno test deploy/stepx/functions/lego-proxy/gateway.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { type Config, Gateway, mapLegoTask, MemoryStore, shanghaiDayStart } from "./gateway.ts";

const photo = new TextEncoder().encode("jpeg-bytes");
const cfg: Config = { backends: ["local", "lego"], localUrl: "https://home", localToken: "tok", legoUrl: "https://lego/skill/v1", legoDailyLimit: 2, localHealthMs: 100 };

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
function fakeFetch(handler: Handler, calls: string[] = []) {
  return ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    return Promise.resolve(handler(url, init));
  }) as typeof fetch;
}
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const recognition = { image: { width: 4, height: 3 }, detections: [], crowded: false, version: "local" };

Deno.test("prefers the home computer and caches by photo", async () => {
  const calls: string[] = [];
  const store = new MemoryStore();
  let polls = 0;
  const gw = new Gateway(cfg, store, fakeFetch((url, init) => {
    if (url.endsWith("/v1/health")) return ok({ ok: true });
    if (url.endsWith("/v1/tasks") && init?.method === "POST") {
      assertEquals((init.headers as Record<string, string>).Authorization, "Bearer tok");
      return ok({ task_id: "L1", status: "queued", queue_ahead: 0, eta_s: 40 });
    }
    if (url.endsWith("/v1/tasks/L1")) return ok(++polls < 2 ? { status: "recognizing", eta_s: 20 } : { status: "done", recognition });
    throw new Error("unexpected " + url);
  }, calls));
  const sub = await gw.submit(photo, 4, 3);
  assertEquals(sub.body.backend, "local");
  assertEquals(sub.body.cached, false);
  const id = String(sub.body.task_id);
  assertEquals((await gw.poll(id)).body.status, "recognizing");
  const done = await gw.poll(id);
  assertEquals(done.body.status, "done");
  assertEquals(done.body.recognition, recognition);
  const again = await gw.submit(photo, 4, 3);
  assertEquals(again.body.cached, true);
  assertEquals(again.body.status, "done");
  assertEquals(calls.filter(c => c.startsWith("POST")).length, 1);
  assert(!calls.some(c => c.includes("lego")));
});

Deno.test("falls back to lego when home is offline, maps pieces, reuses duplicates", async () => {
  const store = new MemoryStore();
  store.user = "u1";
  const gw = new Gateway(cfg, store, fakeFetch((url, init) => {
    if (url.endsWith("/v1/health")) throw new TypeError("connect refused");
    if (url.endsWith("/scans")) {
      assertEquals((init!.headers as Record<string, string>)["X-Lego-User"], "u1");
      return ok({ tasks: [], rejected: [{ code: "duplicate_photo", task_id: "T9" }] }, 400);
    }
    if (url.endsWith("/tasks/T9")) return ok({ status: "done", notice: { code: "pile_photo" }, pieces: [
      { index: 1, accepted: true, low_confidence: false, score: .9, ldraw_part: "3023", ldraw_color: 4, bbox: [10, 20, 30, 40], candidates: [{ ldraw_part: "3023", score: .9 }] },
      { index: 2, accepted: false, low_confidence: true, score: .5, ldraw_part: "99999", ldraw_color: 999, color_hex: "#FAC80A", bbox: [0, 0, 5, 5], candidates: [{ ldraw_part: "3001", score: .3 }] },
      { index: 3, accepted: true, score: .9, ldraw_part: "99999", bbox: [0, 0, 5, 5], candidates: [] },
    ] });
    throw new Error("unexpected " + url);
  }));
  const sub = await gw.submit(photo, 100, 80);
  assertEquals(sub.body.backend, "lego");
  const done = await gw.poll(String(sub.body.task_id));
  const rec = done.body.recognition as ReturnType<typeof mapLegoTask>;
  assertEquals(rec.detections.length, 2);
  assertEquals(rec.detections[0].part, "3023");
  assertEquals(rec.detections[0].uncertain, false);
  assertEquals(rec.detections[0].polygon, [[10, 20], [40, 20], [40, 60], [10, 60]]);
  assertEquals(rec.detections[1].part, "3001");
  assertEquals(rec.detections[1].colour, 14);
  assertEquals(rec.detections[1].uncertain, true);
  assertEquals(rec.quality, "low");
  assertEquals(rec.image, { width: 100, height: 80 });
});

Deno.test("lego budget and status mapping", async () => {
  const store = new MemoryStore();
  store.user = "u1";
  let n = 0;
  const gw = new Gateway({ ...cfg, backends: ["lego"] }, store, fakeFetch(url => {
    if (url.endsWith("/scans")) return ok({ tasks: [{ task_id: `T${++n}` }], eta_s: 140 });
    return ok({ status: "starting_gpu", eta_s: 120, queue_ahead: 0 });
  }));
  const first = await gw.submit(new Uint8Array([1]), 1, 1);
  assertEquals((await gw.poll(String(first.body.task_id))).body.status, "starting");
  await gw.submit(new Uint8Array([2]), 1, 1);
  const third = await gw.submit(new Uint8Array([3]), 1, 1);
  assertEquals(third.status, 503);
  assertEquals(third.body.code, "quota");
});

Deno.test("unknown and malformed task ids", async () => {
  const gw = new Gateway(cfg, new MemoryStore(), fakeFetch(() => ok({})));
  assertEquals((await gw.poll("../x")).body.code, "bad_task");
  assertEquals((await gw.poll("gabcdef123")).status, 404);
  assertEquals((await gw.submit(new Uint8Array(), 1, 1)).body.code, "bad_image");
});

Deno.test("home computer registers its tunnel address with the token", async () => {
  const store = new MemoryStore();
  const seen: string[] = [];
  const gw = new Gateway({ ...cfg, localUrl: undefined }, store, fakeFetch(url => { seen.push(url); return ok({ ok: true }); }));
  assertEquals((await gw.register("wrong", "https://a.example")).status, 401);
  assertEquals((await gw.register(null, "https://a.example")).status, 401);
  assertEquals((await gw.register("tok", "http://a.example")).status, 400);
  const done = await gw.register("tok", "https://a.trycloudflare.com");
  assertEquals(done.body, { ok: true, local_online: true });
  assertEquals(seen, ["https://a.trycloudflare.com/v1/health"]);
  assertEquals(store.home, "https://a.trycloudflare.com");
});

Deno.test("Shanghai day boundary", () => {
  assertEquals(shanghaiDayStart(new Date("2026-11-29T15:59:00Z")), "2026-11-28T16:00:00.000Z");
  assertEquals(shanghaiDayStart(new Date("2026-11-29T16:01:00Z")), "2026-11-29T16:00:00.000Z");
});
