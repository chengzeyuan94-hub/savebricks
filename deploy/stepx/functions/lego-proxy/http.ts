// HTTP surface of the gateway, shared by the edge function and the local dev server.
import { fail, type Gateway, type Reply } from "./gateway.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-savebrick-token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = ({ status, body }: Reply) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

export function makeHandler(gateway: Gateway) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    try {
      const url = new URL(req.url);
      if (req.method === "GET") {
        if (url.searchParams.has("health")) return json(await gateway.health());
        return json(await gateway.poll(url.searchParams.get("task_id") ?? ""));
      }
      if (req.method === "POST" && url.searchParams.has("register")) {
        // From the home computer (scripts/remote-start.sh), never from the web app.
        const token = req.headers.get("x-savebrick-token");
        const body = await req.json().catch(() => ({}));
        return json(await gateway.register(token, typeof body.url === "string" ? body.url.replace(/\/+$/, "") : null));
      }
      if (req.method === "POST") {
        const form = await req.formData();
        const image = form.get("image");
        if (!(image instanceof File)) return json(fail(400, "bad_image"));
        const size = (k: string) => Math.max(1, Math.round(Number(form.get(k)) || 1));
        return json(await gateway.submit(new Uint8Array(await image.arrayBuffer()), size("width"), size("height")));
      }
      return json(fail(405, "upstream"));
    } catch (e) {
      console.error("gateway", e);
      return json(fail(500, "upstream"));
    }
  };
}
