/**
 * Abgleich per Datei: Export mit Änderungsverlauf und Löschvermerken, Vorschau beim Einlesen, Übernahme.
 *
 * Die Datei enthält pro Dokument alle aktuellen Versionen samt Revisionskette (PouchDB-Revisionen),
 * auch Löschvermerke. Beim Einlesen wird nichts geschrieben, bevor die Vorschau bestätigt ist.
 * Übernommene Versionen werden mit ihrer Kette geschrieben (`new_edits: false`), so entstehen
 * dieselben Revisionen wie auf dem anderen Gerät: eine Fortsetzung bleibt eine Fortsetzung,
 * unabhängige Änderungen werden zu einem sichtbaren Konflikt (siehe conflicts.ts).
 */
import {
  SCHEMA_VERSION, APP_VERSION, classify, contentEqual, diffFields, fieldLabel, idType, leafFromDoc, normalizeText, pickWinner,
  type Leaf, type RecipeDoc,
} from "@rezept/shared";
import type { DeviceInfo } from "./local.js";
import { deleteRecipe, loadAll, updateDoc } from "./ops.js";
import type { DB } from "./types.js";

export const EXPORT_FORMAT = "rezeptverwaltung-export";
/** 1 = einfache Sicherung (nur aktuelle Fassung), 2 = mit Änderungsverlauf und Löschvermerken */
export const EXPORT_VERSION = 2;

type Raw = Record<string, any>;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: number;
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  device: string;
  deviceId?: string;
  docs: Raw[];
}

// ---------------------------------------------------------------------------
// Export

/** Alle aktuellen Versionen eines Dokuments (bei Konflikten mehrere), samt Revisionskette; gelöschte inklusive. */
async function leavesOf(db: DB, id: string, attachments: boolean): Promise<Raw[]> {
  try {
    const res = (await (db as any).get(id, { open_revs: "all", revs: true, ...(attachments ? { attachments: true } : {}) })) as { ok?: Raw }[];
    return res.filter((r) => r.ok).map((r) => r.ok as Raw);
  } catch (e) {
    if ((e as { status?: number }).status === 404) return [];
    throw e;
  }
}

export async function buildExportFile(db: DB, dev: DeviceInfo): Promise<ExportFile> {
  const feed = await db.changes({ since: 0, style: "all_docs" } as never);
  const docs: Raw[] = [];
  for (const row of feed.results) {
    if (row.id.startsWith("_")) continue;
    for (const d of await leavesOf(db, row.id, true)) {
      delete d["_conflicts"];
      delete d["_revs_info"];
      docs.push(d);
    }
  }
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    device: dev.name,
    deviceId: dev.id,
    docs,
  };
}

export function parseExportFile(text: string): ExportFile {
  let data: ExportFile;
  try {
    data = JSON.parse(text) as ExportFile;
  } catch {
    throw new Error("Die Datei ist kein gültiges JSON.");
  }
  if (data?.format !== EXPORT_FORMAT || !Array.isArray(data.docs)) throw new Error("Das ist keine Sicherungsdatei dieser App.");
  if (data.schemaVersion > SCHEMA_VERSION || (data.version ?? 1) > EXPORT_VERSION)
    throw new Error("Die Datei stammt von einer neueren App-Version. Bitte zuerst die App aktualisieren.");
  return { ...data, version: data.version ?? 1 };
}

// ---------------------------------------------------------------------------
// Vorschau

export type UnitAction = "add" | "update" | "conflict" | "delete" | "restore" | "extra";

export interface Meta {
  at: string;
  by: string;
}

export interface PlanUnit {
  /** Rezept-ID */
  id: string;
  title: string;
  action: UnitAction;
  /** Vorauswahl in der Vorschau */
  checked: boolean;
  file?: Meta;
  here?: Meta;
  /** deutsche Namen der abweichenden Felder */
  changed: string[];
  /** z. B. "2 Bilder", "Übersetzung EN" */
  extras: string[];
  /** zu schreibende Versionen (bei "delete" leer) */
  write: Raw[];
}

export interface ImportPlan {
  /** Datei im alten Format (ohne Verlauf): es werden nur fehlende Einträge ergänzt */
  legacy: boolean;
  source: { device: string; exportedAt: string; appVersion: string };
  units: PlanUnit[];
  /** Rezepte in der Datei, die hier schon gleich oder neuer sind */
  unchanged: number;
  /** Rezepte, die in der Datei gelöscht sind, hier aber später geändert wurden (bleiben erhalten) */
  keptEdited: string[];
  categories: { added: string[]; merged: string[]; changed: string[]; removed: string[] };
  /** Versionen, die ohne Rückfrage geschrieben werden (Kategorien, gleicher Inhalt mit anderem Verlauf) */
  always: Raw[];
  /** ID einer verschmolzenen Kategorie -> ID der gemeinsamen Kategorie */
  mergedCategories: Record<string, string>;
  /** Kategorien, die in der Datei gelöscht wurden: werden hier nur entfernt, wenn kein Rezept sie mehr nutzt */
  removeCategories: string[];
  shop: { inFile: number; add: Raw[] };
  /** Essensplan: gehört zum jeweiligen Gerät, es werden nur fehlende Einträge ergänzt (auf ausdrücklichen Wunsch) */
  mealPlan: { inFile: number; add: Raw[] };
  /** Anzahl Dokumente in der Datei, die nicht verstanden wurden */
  ignored: number;
}

const FIELD_SKIP = new Set(["coverImageId", "imageIds"]);

function metaOf(d: Raw | undefined): Meta | undefined {
  if (!d) return undefined;
  return { at: String(d["updatedAt"] ?? ""), by: String(d["updatedByName"] ?? d["updatedBy"] ?? "") };
}

function recipeIdOfTranslation(d: Raw): string {
  if (typeof d["recipeId"] === "string") return d["recipeId"];
  return "recipe:" + String(d["_id"]).split(":")[1];
}

interface Change {
  id: string;
  action: "add" | "update" | "conflict" | "restore" | "delete";
  docs: Raw[];
  here?: Raw;
  there?: Raw;
}

/** Vergleicht die Datei mit der lokalen Datenbank. Schreibt nichts. */
export async function analyzeFile(db: DB, file: ExportFile, onProgress?: (done: number, total: number) => void): Promise<ImportPlan> {
  const legacy = file.version < 2;
  const byId = new Map<string, Raw[]>();
  for (const d of file.docs) {
    const id = String(d["_id"] ?? "");
    if (!id || id.startsWith("_")) continue;
    const list = byId.get(id);
    if (list) list.push(d);
    else byId.set(id, [d]);
  }

  const plan: ImportPlan = {
    legacy,
    source: { device: file.device, exportedAt: file.exportedAt, appVersion: file.appVersion },
    units: [],
    unchanged: 0,
    keptEdited: [],
    categories: { added: [], merged: [], changed: [], removed: [] },
    always: [],
    mergedCategories: {},
    removeCategories: [],
    shop: { inFile: 0, add: [] },
    mealPlan: { inFile: 0, add: [] },
    ignored: 0,
  };

  // Welche Dokumente haben hier unbekannte Versionen?
  let candidates: string[];
  if (legacy) {
    candidates = [...byId.keys()];
  } else {
    const query: Record<string, string[]> = {};
    for (const [id, docs] of byId) query[id] = docs.map((d) => String(d["_rev"]));
    const diff = await db.revsDiff(query);
    candidates = Object.keys(diff);
  }

  const localCategories = new Map<string, string>(); // normalisierter Name -> ID
  for (const c of (await loadAll(db)).categories) localCategories.set(normalizeText(c.name), c._id);

  const recipeChanges = new Map<string, Change>();
  const deps = new Map<string, { translations: Change[]; images: Change[] }>();
  const depsOf = (rid: string) => {
    let x = deps.get(rid);
    if (!x) deps.set(rid, (x = { translations: [], images: [] }));
    return x;
  };
  const fileRecipes = new Set<string>();
  for (const [id, docs] of byId) if (idType(id) === "recipe" && docs.some((d) => !d["_deleted"])) fileRecipes.add(id);
  for (const [id, docs] of byId) {
    if (idType(id) === "shop" && docs.some((d) => !d["_deleted"])) plan.shop.inFile++;
    if (idType(id) === "plan" && docs.some((d) => !d["_deleted"])) plan.mealPlan.inFile++;
    if (idType(id) === null) plan.ignored++;
  }

  let done = 0;
  for (const id of candidates) {
    onProgress?.(done++, candidates.length);
    const type = idType(id);
    if (type === null) continue;
    const incomingDocs = byId.get(id) as Raw[];

    let cls;
    let hereDocs: Raw[] = [];
    if (legacy) {
      // alte Datei: nur ergänzen, was hier fehlt
      let exists = true;
      try {
        await db.get(id);
      } catch {
        exists = false;
      }
      const live = incomingDocs.filter((d) => !d["_deleted"]);
      cls = exists || live.length === 0 ? { action: "unchanged" as const, newLeaves: [], uncovered: [] } : { action: "add" as const, newLeaves: [], uncovered: [] };
    } else {
      hereDocs = await leavesOf(db, id, false);
      cls = classify(hereDocs.map(leafFromDoc), incomingDocs.map(leafFromDoc));
    }

    const docsFor = (leaves: readonly Leaf[]): Raw[] => {
      if (legacy) {
        const live = incomingDocs.filter((d) => !d["_deleted"]).map((d) => {
          const { _rev, _revisions, ...rest } = d;
          void _rev; void _revisions;
          return rest;
        });
        return live;
      }
      const revs = new Set(leaves.map((l) => l.rev));
      return incomingDocs.filter((d) => revs.has(String(d["_rev"])));
    };

    if (cls.action === "unchanged") {
      if (cls.note === "kept-edited" && type === "recipe") {
        const w = pickWinner(hereDocs.map(leafFromDoc));
        const wd = hereDocs.find((d) => d["_rev"] === w?.rev);
        plan.keptEdited.push(String(wd?.["title"] ?? id));
      }
      continue;
    }

    const docs = docsFor(cls.newLeaves);
    const newLive = cls.newLeaves.filter((l) => !l.deleted);
    const there = incomingDocs.find((d) => d["_rev"] === pickWinner(newLive)?.rev) ?? docs.find((d) => !d["_deleted"]);
    const hereWinnerRev = pickWinner(hereDocs.map(leafFromDoc))?.rev;
    const here = hereDocs.find((d) => d["_rev"] === hereWinnerRev);

    // Gleicher Inhalt, nur anderer Verlauf: still zusammenführen, keine Rückfrage
    if (cls.action === "conflict" && cls.uncovered.length === 1 && newLive.length === 1) {
      const mine = hereDocs.find((d) => d["_rev"] === cls.uncovered[0]?.rev);
      if (mine && there && contentEqual(mine, there)) {
        plan.always.push(...docs);
        continue;
      }
    }

    const change: Change = { id, action: cls.action as Change["action"], docs, ...(here ? { here } : {}), ...(there ? { there } : {}) };

    switch (type) {
      case "recipe":
        recipeChanges.set(id, change);
        break;
      case "translation":
        if (change.action !== "delete") depsOf(recipeIdOfTranslation(there ?? incomingDocs[0] ?? {})).translations.push(change);
        break;
      case "image":
        if (change.action !== "delete") {
          const rid = there?.["recipeId"] as string | null | undefined;
          if (rid) depsOf(rid).images.push(change);
          else plan.always.push(...docs);
        }
        break;
      case "category": {
        const name = String((there ?? here)?.["name"] ?? id);
        if (change.action === "delete") {
          plan.removeCategories.push(id);
          plan.categories.removed.push(name);
        } else if (change.action === "add") {
          const sameName = localCategories.get(normalizeText(name));
          if (sameName && sameName !== id) {
            // Gleicher Name auf beiden Geräten angelegt: die kleinere ID gilt auf beiden Geräten, damit sie sich einigen
            plan.categories.merged.push(name);
            if (sameName < id) plan.mergedCategories[id] = sameName;
            else {
              plan.mergedCategories[sameName] = id;
              plan.always.push(...docs);
            }
          } else {
            plan.categories.added.push(name);
            plan.always.push(...docs);
          }
        } else {
          plan.categories.changed.push(name);
          plan.always.push(...docs);
        }
        break;
      }
      case "shop":
        if (change.action === "add") plan.shop.add.push(...docs);
        break;
      case "plan":
        if (change.action === "add") plan.mealPlan.add.push(...docs);
        break;
    }
  }
  onProgress?.(candidates.length, candidates.length);

  // Rezepte zu Einheiten zusammenfassen
  const unitIds = new Set<string>([...recipeChanges.keys(), ...[...deps].filter(([, d]) => d.translations.length > 0).map(([id]) => id)]);
  for (const rid of unitIds) {
    const ch = recipeChanges.get(rid);
    const d = deps.get(rid) ?? { translations: [], images: [] };
    const fileDocs = byId.get(rid) ?? [];
    const fileWinner = fileDocs.find((x) => x["_rev"] === pickWinner(fileDocs.filter((x) => !x["_deleted"]).map(leafFromDoc))?.rev);
    const action: UnitAction = ch ? ch.action : "extra";

    const write: Raw[] = [];
    const extras: string[] = [];
    if (action !== "delete") {
      if (ch) write.push(...ch.docs);
      if (ch) {
        if (d.images.length) extras.push(d.images.length === 1 ? "1 Bild" : `${d.images.length} Bilder`);
        for (const im of d.images) write.push(...im.docs);
      }
      for (const t of d.translations) {
        write.push(...t.docs);
        extras.push(`Übersetzung ${String((t.there ?? t.docs[0])?.["lang"] ?? "").toUpperCase()}`.trim());
      }
    }

    const title = String((action === "delete" ? ch?.here : (ch?.there ?? fileWinner))?.["title"] ?? fileWinner?.["title"] ?? rid);
    const changed =
      ch && ch.here && ch.there && (action === "update" || action === "conflict" || action === "restore")
        ? [...new Set(diffFields(ch.here, ch.there).filter((f) => !FIELD_SKIP.has(f.field)).map((f) => fieldLabel(f.field)))]
        : [];

    plan.units.push({
      id: rid,
      title,
      action,
      checked: action !== "delete",
      ...(ch?.there || fileWinner ? { file: metaOf(ch?.there ?? fileWinner) as Meta } : {}),
      ...(ch?.here ? { here: metaOf(ch.here) as Meta } : {}),
      changed,
      extras,
      write,
    });
  }
  const order: Record<UnitAction, number> = { conflict: 0, restore: 1, delete: 2, update: 3, add: 4, extra: 5 };
  plan.units.sort((a, b) => order[a.action] - order[b.action] || a.title.localeCompare(b.title, "de"));

  const touched = plan.units.filter((u) => u.action === "add" || u.action === "update" || u.action === "conflict" || u.action === "restore").length;
  plan.unchanged = Math.max(0, fileRecipes.size - touched);
  return plan;
}

// ---------------------------------------------------------------------------
// Übernahme

export interface ApplyResult {
  added: number;
  updated: number;
  conflicts: number;
  restored: number;
  deleted: number;
  extras: number;
  failed: string[];
}

async function writeDocs(db: DB, docs: Raw[], legacy: boolean, failed: string[]): Promise<void> {
  for (let i = 0; i < docs.length; i += 25) {
    const chunk = docs.slice(i, i + 25);
    try {
      const res = (await db.bulkDocs(chunk as never, legacy ? {} : { new_edits: false })) as unknown as { id?: string; error?: unknown; message?: string }[];
      for (const r of res ?? []) if (r && r.error) failed.push(`${r.id ?? "?"}: ${r.message ?? String(r.error)}`);
    } catch (e) {
      failed.push((e as Error).message);
    }
  }
}

/** Übernimmt die angehakten Einheiten. Gelöscht wird nur, was ausdrücklich angehakt ist. */
export async function applyPlan(db: DB, plan: ImportPlan, selected: ReadonlySet<string>, dev: DeviceInfo, opts: { includeShop?: boolean; includeMealPlan?: boolean } = {}): Promise<ApplyResult> {
  const res: ApplyResult = { added: 0, updated: 0, conflicts: 0, restored: 0, deleted: 0, extras: 0, failed: [] };
  const docs: Raw[] = [...plan.always];
  for (const u of plan.units) {
    if (!selected.has(u.id)) continue;
    docs.push(...u.write);
    if (u.action === "add") res.added++;
    else if (u.action === "update") res.updated++;
    else if (u.action === "conflict") res.conflicts++;
    else if (u.action === "restore") res.restored++;
    else if (u.action === "extra") res.extras++;
  }
  if (opts.includeShop) docs.push(...plan.shop.add);
  if (opts.includeMealPlan) docs.push(...plan.mealPlan.add);
  await writeDocs(db, docs, plan.legacy, res.failed);

  // Rezepte löschen, die in der Datei gelöscht sind (samt Übersetzungen und Bildern, wie beim normalen Löschen)
  for (const u of plan.units) {
    if (u.action !== "delete" || !selected.has(u.id)) continue;
    try {
      await deleteRecipe(db, (await db.get(u.id)) as unknown as RecipeDoc);
      res.deleted++;
    } catch (e) {
      res.failed.push(`${u.title}: ${(e as Error).message}`);
    }
  }

  // Kategorien mit gleichem Namen zusammenführen: Rezepte zeigen auf die gemeinsame Kategorie
  const merged = plan.mergedCategories;
  if (Object.keys(merged).length > 0) {
    for (const r of (await loadAll(db)).recipes) {
      if (!r.categoryIds.some((c) => c in merged)) continue;
      await updateDoc<RecipeDoc>(db, r._id, dev, (d) => {
        d.categoryIds = [...new Set(d.categoryIds.map((c) => merged[c] ?? c))];
      });
    }
    for (const old of Object.keys(merged)) {
      try {
        const cur = await db.get(old);
        await db.remove(cur._id, cur._rev);
      } catch {
        /* nie hier vorhanden */
      }
    }
  }

  // In der Datei gelöschte Kategorien nur entfernen, wenn hier kein Rezept sie mehr nutzt
  if (plan.removeCategories.length > 0) {
    const used = new Set((await loadAll(db)).recipes.flatMap((r) => r.categoryIds));
    for (const id of plan.removeCategories) {
      if (used.has(id)) continue;
      try {
        const cur = await db.get(id);
        await db.remove(cur._id, cur._rev);
      } catch {
        /* schon weg */
      }
    }
  }
  return res;
}
