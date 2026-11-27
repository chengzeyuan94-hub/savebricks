import { useEffect, useState } from "react";
import { modelThumb, partThumb } from "./thumbs";
import type { RenderPlacement } from "../types";

export function PartThumb({ part, colour, size = 56 }: { part: string; colour: number; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (part === "other") return;
    partThumb(part, colour).then((u) => live && setUrl(u), () => undefined);
    return () => {
      live = false;
    };
  }, [part, colour]);
  return (
    <span className="thumb" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" width={size} height={size} /> : <span className="thumb-wait" />}
    </span>
  );
}

export function ModelThumb({ k, placements, size = 140 }: { k: string; placements: RenderPlacement[]; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    modelThumb(k, placements).then((u) => live && setUrl(u), () => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k]);
  return (
    <span className="thumb model" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : <span className="thumb-wait" />}
    </span>
  );
}
