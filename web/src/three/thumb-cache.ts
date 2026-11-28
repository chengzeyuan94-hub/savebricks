import { kvGet, kvSet } from "../persist";
import type { Model } from "../types";

// Bump when the thumbnail camera, lighting, model palette or mesh pack changes.
export const THUMB_STYLE = "warm-2";
export function libraryKey(model: Model): string {
  // Geometry and designer colours can change while the public model ID stays the same.
  const input = JSON.stringify(model.steps);
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  return model.id + "-" + (hash >>> 0).toString(36);
}
const working = new Map<string, Promise<string>>();
/** Share in-flight work, including the read of an image produced during an earlier visit. */
export function cachedThumb(key: string, create: () => Promise<string>): Promise<string> {
  const storageKey = "thumb:" + THUMB_STYLE + ":" + key;
  const existing = working.get(storageKey);
  if (existing) return existing;
  const pending = (async () => {
    const stored = await kvGet<string>(storageKey);
    if (stored) return stored;
    const url = await create();
    await kvSet(storageKey, url).catch(() => { /* A full image cache still permits rendering this thumbnail. */ });
    return url;
  })();
  working.set(storageKey, pending);
  void pending.then(() => working.delete(storageKey), () => working.delete(storageKey));
  return pending;
}
