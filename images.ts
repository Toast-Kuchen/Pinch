/** Bildaufbereitung im Browser: Ausrichtung korrigieren, verkleinern, Vorschaubild erzeugen. */
import { useEffect, useState } from "react";
import type { PreparedImage } from "../db/ops.js";
import { getImageBlob } from "../db/ops.js";
import { getLocal } from "../db/store.js";

async function decode(blob: Blob): Promise<{ draw: CanvasImageSource; width: number; height: number; close(): void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return { draw: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* Fallback unten */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { draw: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } catch {
    throw new Error("Das Bild konnte nicht gelesen werden (Format nicht unterstützt?).");
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

function toBlob(c: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Bild konnte nicht umgewandelt werden."))), "image/jpeg", quality));
}

async function render(src: Awaited<ReturnType<typeof decode>>, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Bildverarbeitung nicht verfügbar.");
  ctx.fillStyle = "#fff"; // Transparenz (PNG) sauber auf Weiß
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src.draw, 0, 0, w, h);
  return { blob: await toBlob(c, quality), width: w, height: h };
}

/** Speicherfassung: Original max. 1600 px, Vorschau 400 px (beides JPEG). */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const src = await decode(file);
  try {
    const full = await render(src, 1600, 0.85);
    const thumb = await render(src, 400, 0.8);
    return { file: full.blob, thumb: thumb.blob, width: full.width, height: full.height, mime: "image/jpeg" };
  } finally {
    src.close();
  }
}

/** Für die Texterkennung: große Fotos verkleinern (spart Upload), Lesbarkeit bleibt. */
export async function prepareForOcr(file: Blob): Promise<Blob> {
  if (file.size < 2.5 * 1024 * 1024 && /^image\/(jpeg|png)$/.test(file.type)) return file;
  const src = await decode(file);
  try {
    return (await render(src, 2800, 0.9)).blob;
  } finally {
    src.close();
  }
}

// ---- Anzeige: lokale Bilder als Object-URL (mit Zwischenspeicher) ----

const cache = new Map<string, Promise<string | null>>();

export function imageUrl(id: string, which: "file" | "thumb", rev?: string): Promise<string | null> {
  const key = `${id}|${which}|${rev ?? ""}`;
  let p = cache.get(key);
  if (!p) {
    p = getImageBlob(getLocal(), id, which).then((b) => (b ? URL.createObjectURL(b) : null));
    cache.set(key, p);
  }
  return p;
}

export function useImageUrl(id: string | null | undefined, which: "file" | "thumb", rev?: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (id) void imageUrl(id, which, rev).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id, which, rev]);
  return url;
}
