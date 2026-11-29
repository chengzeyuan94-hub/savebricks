// StepX / Supabase edge function `<project prefix>-lego-proxy`: the recognition gateway.
//   POST   multipart image,width,height  → { task_id, status, backend, cached, queue_ahead?, eta_s? }
//   GET    ?task_id=…                    → { status, backend, queue_ahead?, eta_s?, progress? } | done + recognition | failed + code
//   GET    ?health=1                     → backends, whether the home computer is online, today's lego usage
// Secrets (platform function secrets, never in the web bundle):
//   RECOGNITION_BACKENDS  "local,lego" (default) | "lego" | "local"
//   LOCAL_BACKEND_URL     optional fixed https address of the home tunnel; otherwise the address the
//                         home computer registers with POST ?register (scripts/remote-start.sh)
//   LOCAL_BACKEND_TOKEN   same value as SAVEBRICK_REMOTE_TOKEN on the home computer
//   LEGO_DAILY_LIMIT      photos per day sent to lego-moc (default 50; the service allows 60 per user ID)
import { createClient } from "jsr:@supabase/supabase-js@2";
import { type Backend, Gateway, type Store, type Task } from "./gateway.ts";
import { makeHandler } from "./http.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const store: Store = {
  async findBySha(sha256) {
    const { data } = await db.from("recognition_tasks").select("*").eq("sha256", sha256).neq("status", "failed")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    return (data as Task | null) ?? null;
  },
  async get(id) {
    const { data } = await db.from("recognition_tasks").select("*").eq("id", id).maybeSingle();
    return (data as Task | null) ?? null;
  },
  async insert(task) {
    const { error } = await db.from("recognition_tasks").insert(task);
    if (error) throw new Error(error.message);
  },
  async update(id, patch) {
    const { error } = await db.from("recognition_tasks").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
  },
  async legoTasksSince(iso) {
    const { count } = await db.from("recognition_tasks").select("id", { count: "exact", head: true }).eq("backend", "lego").gte("created_at", iso);
    return count ?? 0;
  },
  async legoUser() {
    const { data } = await db.from("lego_proxy_state").select("user_id").eq("id", 1).maybeSingle();
    return (data?.user_id as string | undefined) ?? null;
  },
  async saveLegoUser(userId) {
    await db.from("lego_proxy_state").upsert({ id: 1, user_id: userId });
  },
  async localUrl() {
    const { data } = await db.from("recognition_settings").select("value").eq("key", "local_url").maybeSingle();
    return (data?.value as string | undefined) ?? null;
  },
  async saveLocalUrl(url) {
    const { error } = await db.from("recognition_settings").upsert({ key: "local_url", value: url, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  },
};

const gateway = new Gateway({
  backends: (Deno.env.get("RECOGNITION_BACKENDS") ?? "local,lego").split(",").map(s => s.trim()).filter((s): s is Backend => s === "local" || s === "lego"),
  localUrl: Deno.env.get("LOCAL_BACKEND_URL")?.replace(/\/+$/, ""),
  localToken: Deno.env.get("LOCAL_BACKEND_TOKEN"),
  legoUrl: "https://lego.groundrl.com/skill/v1",
  legoDailyLimit: Number(Deno.env.get("LEGO_DAILY_LIMIT") ?? 50),
  localHealthMs: 2500,
}, store);

Deno.serve(makeHandler(gateway));
