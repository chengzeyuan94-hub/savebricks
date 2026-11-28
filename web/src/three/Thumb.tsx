import { useEffect, useMemo, useRef, useState } from "react";
import { renderPlacements } from "../engine";
import { modelPreview } from "./model-preview";
import type { Model, RenderPlacement } from "../types";
import { cachedThumb, libraryKey, THUMB_STYLE } from "./thumb-cache";

function Thumb({ load, placeholder, size, model = false }: {
  load: () => Promise<string>; placeholder?: string; size: number; model?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<{ load: () => Promise<string>; url: string }>();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let live = true;
    const begin = () => { void load().then(url => { if (live) setImage({load, url}); }, () => undefined); };
    const observer = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); begin(); }
    }, {rootMargin:"40px"}) : null;
    if (observer) observer.observe(node); else begin();
    return () => { live = false; observer?.disconnect(); };
  }, [load]);
  const url = image?.load === load ? image.url : placeholder;
  return <span className={model ? "thumb model" : "thumb"} ref={ref} style={{width:size,height:size,maxWidth:"100%"}}>
    {url ? <img src={url} alt="" width={size} height={size} /> : <span className="thumb-wait" />}
  </span>;
}

export function PartThumb({ part, colour, size = 56 }: { part: string; colour: number; size?: number }) {
  const load = useMemo(() => async () => {
    if (part === "other") return "";
    return cachedThumb("part:" + part + ":" + colour, async () => (await import("./thumbs")).partThumb(part, colour));
  }, [part, colour]);
  return <Thumb load={load} size={size} />;
}
export function ModelThumb({ k, placements, size = 140 }: { k: string; placements: RenderPlacement[]; size?: number }) {
  const load = useMemo(() => async () => (await import("./thumbs")).modelThumb(k, placements), [k,placements]);
  return <Thumb load={load} size={size} model />;
}

export function LibraryThumb({ model, size = 144, adaptive = false }: { model: Model; size?: number; adaptive?: boolean }) {
  const key = useMemo(() => libraryKey(model), [model]);
  const [failedKey, setFailedKey] = useState<string>();
  const load = useMemo(() => () => cachedThumb("library:" + key, async () =>
    (await import("./thumbs")).modelThumb("library:" + key, renderPlacements(model))
  ), [model, key]);
  const placeholder = useMemo(() => adaptive ? modelPreview(model)
    : model.image && import.meta.env.BASE_URL + "library/" + model.image, [model, adaptive]);
  if (!adaptive && failedKey !== key) {
    const src = import.meta.env.BASE_URL + "thumbnails/" + THUMB_STYLE + "/" + encodeURIComponent(key) + ".webp";
    return <span className="thumb model" style={{ width: size, height: size, maxWidth: "100%" }}>
      <img src={src} width={size} height={size} loading="lazy" alt="" onError={() => setFailedKey(key)} />
    </span>;
  }
  return <Thumb load={load} size={size} model placeholder={placeholder} />;
}
