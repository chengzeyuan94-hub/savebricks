// Local stand-in for the edge function: same code, in-memory task table.
//   deno run --allow-net --allow-env --allow-read deploy/stepx/dev-gateway.ts
// Environment: PORT (8275), RECOGNITION_BACKENDS, LOCAL_BACKEND_URL, LOCAL_BACKEND_TOKEN
// (or LOCAL_BACKEND_TOKEN_FILE), LEGO_DAILY_LIMIT, LEGO_USER_FILE (lego-moc ID JSON, created on first use).
import { type Backend, Gateway, MemoryStore } from "./functions/lego-proxy/gateway.ts";
import { makeHandler } from "./functions/lego-proxy/http.ts";

const env = (k: string) => Deno.env.get(k);
const token = env("LOCAL_BACKEND_TOKEN") ?? (env("LOCAL_BACKEND_TOKEN_FILE") ? Deno.readTextFileSync(env("LOCAL_BACKEND_TOKEN_FILE")!).trim() : undefined);
const store = new MemoryStore();
const userFile = env("LEGO_USER_FILE");
if (userFile) {
  try { store.user = JSON.parse(Deno.readTextFileSync(userFile)).user_id ?? null; } catch { /* created on first lego call */ }
  const save = store.saveLegoUser.bind(store);
  store.saveLegoUser = async id => { await save(id); Deno.writeTextFileSync(userFile, JSON.stringify({ user_id: id })); };
}
const gateway = new Gateway({
  backends: (env("RECOGNITION_BACKENDS") ?? "local,lego").split(",").map(s => s.trim()).filter((s): s is Backend => s === "local" || s === "lego"),
  localUrl: env("LOCAL_BACKEND_URL")?.replace(/\/+$/, ""),
  localToken: token,
  legoUrl: "https://lego.groundrl.com/skill/v1",
  legoDailyLimit: Number(env("LEGO_DAILY_LIMIT") ?? 50),
  localHealthMs: 2500,
}, store);
Deno.serve({ port: Number(env("PORT") ?? 8275), hostname: "127.0.0.1" }, makeHandler(gateway));
