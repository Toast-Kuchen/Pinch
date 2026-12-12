/** Sicherung als Datei: Datei erzeugen und herunterladen. Das Einlesen mit Vorschau steht in db/transfer.ts. */
import { buildExportFile } from "../db/transfer.js";
import { getDeviceInfo, getLocal } from "../db/store.js";

/** Dateiname, an dem man das Gerät erkennt: rezepte-iphone-2026-12-12.json */
export function exportFileName(deviceName: string, now: Date = new Date()): string {
  const slug = deviceName
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 24);
  return `rezepte-${slug || "geraet"}-${now.toISOString().slice(0, 10)}.json`;
}

export async function buildExport(): Promise<{ blob: Blob; count: number; name: string }> {
  const dev = getDeviceInfo();
  const file = await buildExportFile(getLocal(), dev);
  const count = file.docs.filter((d) => !d["_deleted"]).length;
  return { blob: new Blob([JSON.stringify(file)], { type: "application/json" }), count, name: exportFileName(dev.name) };
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
