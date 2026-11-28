import { useEffect, useState } from "react";
import { colourHex } from "../catalog";
import { distinctDetections } from "../review-background";
import { getPhotoUrl } from "../state";
import type { Recognition } from "../types";

const cache = new WeakMap<Recognition, Promise<ReadonlySet<string>>>();

async function inspect(rec: Recognition) {
  const distinct = new Set<string>();
  const photos = rec.photos ?? [{ id: "original", ...rec.image }];
  for (const frame of photos) {
    const url = getPhotoUrl(frame.id);
    if (!url) continue;
    const image = new Image();
    try {
      image.src = url;
      await image.decode();
      if (Math.abs(image.naturalWidth / image.naturalHeight / (frame.width / frame.height) - 1) > 0.01) continue;
      const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) continue;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const detections = rec.detections.filter((d) => (d.photoId ?? "original") === frame.id);
      const safe = distinctDetections(
        ctx.getImageData(0, 0, canvas.width, canvas.height),
        frame,
        detections,
        colourHex,
      );
      for (const id of safe) distinct.add(id);
    } catch {
      // Missing, unreadable or non-local photos can only be checked one piece at a time.
    }
  }
  return distinct;
}

export function useBatchContrast(rec?: Recognition) {
  const [checked, setChecked] = useState<{ rec: Recognition; ids: ReadonlySet<string> }>();
  useEffect(() => {
    if (!rec) return;
    let active = true;
    let result = cache.get(rec);
    if (!result) {
      result = inspect(rec);
      cache.set(rec, result);
    }
    void result.then((ids) => {
      if (active) setChecked({ rec, ids });
    });
    return () => {
      active = false;
    };
  }, [rec]);
  return checked && checked.rec === rec ? checked.ids : undefined;
}
