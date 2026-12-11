/**
 * Konflikte: Erkennen, automatisch bereinigen (nur bei identischem Inhalt) und gezielt auflösen.
 * Es wird nie stillschweigend eine Version verworfen, die sich inhaltlich unterscheidet.
 */
import { buildResolved, contentEqual, diffFields, nowIso, type Choice, type FieldDiff } from "@rezept/shared";
import type { DeviceInfo } from "./local.js";
import type { ConflictInfo, DB } from "./types.js";

function titleOf(d: Record<string, any>): string {
  return String(d["title"] ?? d["name"] ?? d["_id"]);
}

export async function findConflicts(db: DB): Promise<ConflictInfo[]> {
  const res = await db.allDocs({ conflicts: true, include_docs: true });
  const out: ConflictInfo[] = [];
  for (const row of res.rows) {
    const d = row.doc as Record<string, any> | undefined;
    if (!d || !d["_conflicts"]?.length) continue;
    out.push({ id: d["_id"], type: String(d["type"] ?? "?"), title: titleOf(d), winnerRev: d["_rev"], otherRevs: [...d["_conflicts"]] });
  }
  return out;
}

/** Entfernt Konfliktversionen, die inhaltlich identisch zum Gewinner sind. Gibt die Zahl bereinigter Versionen zurück. */
export async function autoResolveIdentical(db: DB): Promise<number> {
  let cleaned = 0;
  for (const c of await findConflicts(db)) {
    const winner = await db.get(c.id);
    for (const rev of c.otherRevs) {
      let other: Record<string, any>;
      try {
        other = await db.get(c.id, { rev });
      } catch {
        continue;
      }
      if (!other["_deleted"] && contentEqual(winner, other)) {
        try {
          await db.remove(c.id, rev);
          cleaned++;
        } catch {
          /* gleichzeitig erledigt */
        }
      }
    }
  }
  return cleaned;
}

export interface ConflictDetail {
  id: string;
  type: string;
  current: Record<string, any>;
  other: Record<string, any>;
  otherRev: string;
  moreRevs: number;
  diffs: FieldDiff[];
}

export async function loadConflict(db: DB, id: string): Promise<ConflictDetail | null> {
  const current = (await db.get(id, { conflicts: true })) as Record<string, any>;
  const revs: string[] = current["_conflicts"] ?? [];
  if (!revs.length) return null;
  const otherRev = revs[0] as string;
  const other = (await db.get(id, { rev: otherRev })) as Record<string, any>;
  return { id, type: String(current["type"]), current, other, otherRev, moreRevs: revs.length - 1, diffs: diffFields(current, other) };
}

/**
 * Löst EINE Konfliktversion auf. `choices` legt pro abweichendem Feld fest, welche Version gilt.
 * Ergebnis wird als neue Revision auf der aktuellen Version gespeichert, die andere Version wird abgeschlossen.
 */
export async function resolveConflict(db: DB, detail: ConflictDetail, choices: Record<string, Choice>, dev: DeviceInfo): Promise<void> {
  const fresh = (await db.get(detail.id, { conflicts: true })) as Record<string, any>;
  if (!(fresh["_conflicts"] ?? []).includes(detail.otherRev)) return; // inzwischen erledigt
  const resolved = buildResolved(fresh, detail.other, choices);
  delete resolved["_conflicts"];
  await db.put({ ...resolved, _id: detail.id, _rev: fresh["_rev"], updatedAt: nowIso(), updatedBy: dev.id, updatedByName: dev.name } as never);
  await db.remove(detail.id, detail.otherRev);
}

export const keepAllCurrent = (d: ConflictDetail): Record<string, Choice> => Object.fromEntries(d.diffs.map((x) => [x.field, "current" as Choice]));
export const takeAllOther = (d: ConflictDetail): Record<string, Choice> => Object.fromEntries(d.diffs.map((x) => [x.field, "other" as Choice]));
