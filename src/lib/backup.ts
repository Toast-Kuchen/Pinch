/** Lokale Sicherung als JSON-Datei (unabhängig vom Server – zusätzliche Sicherheit, vor allem auf iPhone/iPad). */
import { APP_VERSION, SCHEMA_VERSION } from "@rezept/shared";
import { getDeviceInfo, getLocal, refresh } from "../db/store.js";

export const EXPORT_FORMAT = "rezeptverwaltung-export";

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: 1;
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  device: string;
  docs: Record<string, unknown>[];
}

export async function buildExport(): Promise<{ blob: Blob; count: number }> {
  const res = await getLocal().allDocs({ include_docs: true, attachments: true });
  const docs: Record<string, unknown>[] = [];
  for (const row of res.rows) {
    const d = row.doc as Record<string, unknown> | undefined;
    if (!d || row.id.startsWith("_design/")) continue;
    const { _rev, ...rest } = d;
    void _rev;
    docs.push(rest);
  }
  const file: ExportFile = {
    format: EXPORT_FORMAT, version: 1, appVersion: APP_VERSION, schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(), device: getDeviceInfo().name, docs,
  };
  return { blob: new Blob([JSON.stringify(file)], { type: "application/json" }), count: docs.length };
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

/** Übernimmt nur Einträge, die lokal noch fehlen (überschreibt nie etwas). */
export async function importExport(text: string): Promise<{ added: number; skipped: number }> {
  let data: ExportFile;
  try {
    data = JSON.parse(text) as ExportFile;
  } catch {
    throw new Error("Die Datei ist kein gültiges JSON.");
  }
  if (data?.format !== EXPORT_FORMAT || !Array.isArray(data.docs)) throw new Error("Das ist keine Exportdatei dieser App.");
  if (data.schemaVersion > SCHEMA_VERSION) throw new Error("Die Datei stammt von einer neueren App-Version. Bitte zuerst die App aktualisieren.");
  const db = getLocal();
  let added = 0;
  let skipped = 0;
  for (const d of data.docs) {
    const id = String(d["_id"] ?? "");
    if (!id || id.startsWith("_")) continue;
    try {
      await db.get(id);
      skipped++;
      continue;
    } catch {
      /* fehlt lokal */
    }
    const { _rev, _conflicts, ...rest } = d as Record<string, unknown>;
    void _rev; void _conflicts;
    try {
      await db.put(rest as never);
      added++;
    } catch {
      skipped++;
    }
  }
  await refresh();
  return { added, skipped };
}
