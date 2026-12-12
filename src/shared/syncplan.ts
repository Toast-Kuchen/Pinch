/**
 * Abgleich per Datei: Vergleich der Änderungsverläufe (Revisionsbäume) eines Dokuments
 * auf diesem Gerät mit dem Verlauf in einer Sicherungsdatei.
 *
 * Reine Funktionen ohne Datenbank. Eine "Version" (Leaf) ist das jeweils letzte Glied
 * einer Änderungskette; zu jeder gehört die Liste aller Vorgängerversionen (`ancestry`,
 * inklusive der Version selbst). Daran lässt sich erkennen, ob die Datei eine Fortsetzung
 * der lokalen Fassung ist, hinter ihr zurückliegt oder unabhängig davon geändert wurde.
 */

export interface Revisions {
  start: number;
  ids: string[];
}

export interface Leaf {
  rev: string;
  deleted: boolean;
  /** alle Revisionen dieser Kette, die neueste zuerst, inklusive `rev` selbst */
  ancestry: string[];
}

/** Revisionsliste (neueste zuerst) aus dem `_revisions`-Feld; ohne Verlauf nur die Revision selbst. */
export function ancestryOf(rev: string, revisions?: Revisions | null): string[] {
  if (revisions && Array.isArray(revisions.ids) && revisions.ids.length > 0) {
    return revisions.ids.map((h, i) => `${revisions.start - i}-${h}`);
  }
  return [rev];
}

export function leafFromDoc(doc: { _rev?: string; _deleted?: boolean; _revisions?: Revisions | null }): Leaf {
  const rev = String(doc._rev ?? "");
  return { rev, deleted: !!doc._deleted, ancestry: ancestryOf(rev, doc._revisions) };
}

function generation(rev: string): number {
  return Number.parseInt(rev, 10) || 0;
}

/** Gewinner unter mehreren Versionen (wie PouchDB): lebende vor gelöschten, dann längere Kette, dann höhere Prüfsumme. */
export function pickWinner<T extends { rev: string; deleted: boolean }>(leaves: readonly T[]): T | undefined {
  return [...leaves].sort((a, b) => {
    if (a.deleted !== b.deleted) return a.deleted ? 1 : -1;
    const g = generation(b.rev) - generation(a.rev);
    if (g !== 0) return g;
    return a.rev < b.rev ? 1 : a.rev > b.rev ? -1 : 0;
  })[0];
}

export type DocAction =
  /** schon vorhanden, gleich oder hier neuer: nichts zu tun */
  | "unchanged"
  /** hier noch nicht vorhanden: ergänzen */
  | "add"
  /** die Datei setzt die lokale Fassung fort: aktualisieren */
  | "update"
  /** hier und in der Datei unabhängig geändert: beide Fassungen behalten, Konfliktansicht */
  | "conflict"
  /** in der Datei gelöscht (und hier seither nicht geändert): nachfragen */
  | "delete"
  /** hier gelöscht, in der Datei danach weiter bearbeitet: nachfragen */
  | "restore";

export interface Classification {
  action: DocAction;
  /** Versionen aus der Datei, die hier noch fehlen und geschrieben werden müssen */
  newLeaves: Leaf[];
  /** Lokale lebende Versionen, die die Datei nicht kennt (nur bei "conflict") */
  uncovered: Leaf[];
  /** Hinweis bei "unchanged" */
  note?: "kept-edited" | "both-deleted";
}

/**
 * Entscheidet, was beim Einlesen mit einem Dokument geschehen soll.
 * @param local  alle Versionen (Leafs) hier, leer = Dokument war hier nie vorhanden
 * @param incoming alle Versionen (Leafs) in der Datei
 */
export function classify(local: readonly Leaf[], incoming: readonly Leaf[]): Classification {
  const none: Classification = { action: "unchanged", newLeaves: [], uncovered: [] };
  if (incoming.length === 0) return none;

  const known = new Set(local.flatMap((l) => l.ancestry));
  const newLeaves = incoming.filter((i) => !known.has(i.rev));
  if (newLeaves.length === 0) return none;

  const fileLive = incoming.some((i) => !i.deleted);
  if (local.length === 0) return fileLive ? { action: "add", newLeaves, uncovered: [] } : none;

  const localLive = local.filter((l) => !l.deleted);

  // In der Datei gelöscht
  if (!fileLive) {
    if (localLive.length === 0) return { ...none, note: "both-deleted" };
    const knownToFile = localLive.every((l) => incoming.some((i) => i.ancestry.includes(l.rev)));
    return knownToFile ? { action: "delete", newLeaves, uncovered: [] } : { ...none, note: "kept-edited" };
  }

  const newLive = newLeaves.filter((n) => !n.deleted);

  // Hier gelöscht, in der Datei danach weiter bearbeitet
  if (localLive.length === 0) return newLive.length > 0 ? { action: "restore", newLeaves, uncovered: [] } : none;

  const fileTree = new Set(incoming.flatMap((i) => i.ancestry));
  const uncovered = localLive.filter((l) => !fileTree.has(l.rev));

  if (newLive.length > 1) return { action: "conflict", newLeaves, uncovered };
  if (uncovered.length === 0) return { action: "update", newLeaves, uncovered: [] };
  // Die Datei kennt lokale Änderungen nicht. Bringt sie nur Abschlüsse (gelöschte Zweige) mit, ist das keine Gegenänderung.
  if (newLive.length === 0) return { action: "update", newLeaves, uncovered };
  return { action: "conflict", newLeaves, uncovered };
}
