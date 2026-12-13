/**
 * Alle Schreib- und Leseoperationen auf der lokalen Datenbank.
 * Jede Funktion bekommt die Datenbank und die Geräteinfo übergeben (gut testbar, ohne Browser).
 */
import {
  ID_PREFIX, SCHEMA_VERSION, nowIso, newCategoryId, newImageId, newPlanId, newShopId, planAddToList, translationId,
  cleanPlanDraft, entriesInRange, isDateKey, isPlanSlot, mergeDrafts, migrateDoc, nextSortKey, textFingerprint, validateRecipe,
  type CategoryDoc, type ImageDoc, type ImageSource, type PlanDraft, type PlanEntryDoc, type PlanSlot, type RecipeDoc, type ShopDraft, type ShopItemDoc,
  type TranslationDoc,
} from "@rezept/shared";
import type { DB } from "./types.js";
import type { DeviceInfo } from "./local.js";

export class ConflictError extends Error {
  constructor() {
    super("Das Rezept wurde in der Zwischenzeit geändert (z. B. in einem anderen Fenster). Bitte neu laden.");
  }
}

const meta = (dev: DeviceInfo) => ({ updatedAt: nowIso(), updatedBy: dev.id, updatedByName: dev.name });

/** Liest, ändert und schreibt mit Wiederholung bei 409 (für kleine, unabhängige Änderungen). */
export async function updateDoc<T extends { _id: string; _rev?: string }>(
  db: DB,
  id: string,
  dev: DeviceInfo,
  mutate: (doc: T) => T | void,
  attempts = 4,
): Promise<T> {
  for (let i = 0; i < attempts; i++) {
    const cur = (await db.get(id)) as unknown as T;
    const work = structuredClone(cur);
    const next = (mutate(work) ?? work) as T;
    try {
      const res = await db.put({ ...next, ...meta(dev), _id: id, _rev: cur._rev } as never);
      return { ...next, _rev: res.rev };
    } catch (e) {
      if ((e as { status?: number }).status !== 409 || i === attempts - 1) throw e;
    }
  }
  throw new ConflictError();
}

// ---------------- Rezepte ----------------

export async function loadAll(db: DB) {
  const res = await db.allDocs({ include_docs: true });
  const recipes: RecipeDoc[] = [];
  const categories: CategoryDoc[] = [];
  const translations: TranslationDoc[] = [];
  const shop: ShopItemDoc[] = [];
  const plan: PlanEntryDoc[] = [];
  const images = new Map<string, ImageDoc>();
  for (const row of res.rows) {
    const d = row.doc as Record<string, any> | undefined;
    if (!d || row.id.startsWith("_design/")) continue;
    const doc = migrateDoc(d) as any;
    switch (doc.type) {
      case "recipe": recipes.push(doc); break;
      case "category": categories.push(doc); break;
      case "translation": translations.push(doc); break;
      case "shop": shop.push(doc); break;
      case "plan": plan.push(doc); break;
      case "image": images.set(doc._id, doc); break;
    }
  }
  categories.sort((a, b) => a.name.localeCompare(b.name, "de"));
  shop.sort((a, b) => a.sortKey - b.sortKey);
  plan.sort((a, b) => a.date.localeCompare(b.date) || a.sortKey - b.sortKey);
  return { recipes, categories, translations, shop, plan, images };
}

export async function saveRecipe(db: DB, recipe: RecipeDoc, dev: DeviceInfo): Promise<RecipeDoc> {
  const errs = validateRecipe(recipe);
  if (errs.length) throw new Error(errs.join(" "));
  const doc = { ...recipe, schemaVersion: SCHEMA_VERSION, title: recipe.title.trim(), ...meta(dev) };
  try {
    const res = await db.put(doc as never);
    return { ...doc, _rev: res.rev };
  } catch (e) {
    if ((e as { status?: number }).status === 409) throw new ConflictError();
    throw e;
  }
}

export async function toggleFavorite(db: DB, id: string, dev: DeviceInfo): Promise<RecipeDoc> {
  return updateDoc<RecipeDoc>(db, id, dev, (d) => {
    d.favorite = !d.favorite;
  });
}

/** Löscht das Rezept samt Übersetzungen und Bildern. */
export async function deleteRecipe(db: DB, recipe: RecipeDoc): Promise<void> {
  const docs: { _id: string; _rev: string; _deleted: true }[] = [];
  const cur = await db.get(recipe._id);
  docs.push({ _id: cur._id, _rev: cur._rev, _deleted: true });
  const rel = await db.allDocs({ include_docs: false, startkey: ID_PREFIX.translation + recipe._id.slice(ID_PREFIX.recipe.length), endkey: ID_PREFIX.translation + recipe._id.slice(ID_PREFIX.recipe.length) + "￰" });
  for (const r of rel.rows) docs.push({ _id: r.id, _rev: r.value.rev, _deleted: true });
  for (const imgId of recipe.imageIds) {
    try {
      const img = await db.get(imgId);
      docs.push({ _id: img._id, _rev: img._rev, _deleted: true });
    } catch {
      /* Bild schon weg */
    }
  }
  await db.bulkDocs(docs as never);
}

// ---------------- Kategorien ----------------

export async function addCategory(db: DB, name: string, dev: DeviceInfo, existing: readonly CategoryDoc[]): Promise<CategoryDoc> {
  const n = name.trim();
  if (!n) throw new Error("Bitte einen Namen eingeben.");
  const dup = existing.find((c) => c.name.toLowerCase() === n.toLowerCase());
  if (dup) return dup;
  const doc: CategoryDoc = { _id: newCategoryId(), type: "category", name: n, sortOrder: existing.length, schemaVersion: SCHEMA_VERSION, createdAt: nowIso(), ...meta(dev) };
  const res = await db.put(doc as never);
  return { ...doc, _rev: res.rev };
}

export async function renameCategory(db: DB, id: string, name: string, dev: DeviceInfo) {
  const n = name.trim();
  if (!n) throw new Error("Bitte einen Namen eingeben.");
  return updateDoc<CategoryDoc>(db, id, dev, (c) => {
    c.name = n;
  });
}

/** Entfernt die Kategorie und löst sie aus allen Rezepten. */
export async function deleteCategory(db: DB, id: string, recipes: readonly RecipeDoc[], dev: DeviceInfo) {
  for (const r of recipes.filter((x) => x.categoryIds.includes(id))) {
    await updateDoc<RecipeDoc>(db, r._id, dev, (d) => {
      d.categoryIds = d.categoryIds.filter((c) => c !== id);
    });
  }
  const cur = await db.get(id);
  await db.remove(cur._id, cur._rev);
}

// ---------------- Bilder ----------------

export interface PreparedImage {
  file: Blob;
  thumb: Blob;
  width: number;
  height: number;
  mime: string;
}

export async function addImage(db: DB, recipeId: string | null, img: PreparedImage, source: ImageSource, dev: DeviceInfo): Promise<ImageDoc> {
  const doc: ImageDoc = {
    _id: newImageId(),
    type: "image",
    recipeId,
    mime: img.mime,
    width: img.width,
    height: img.height,
    bytes: img.file.size,
    source,
    schemaVersion: SCHEMA_VERSION,
    createdAt: nowIso(),
    ...meta(dev),
    _attachments: {
      file: { content_type: img.mime, data: img.file },
      thumb: { content_type: img.mime, data: img.thumb },
    },
  };
  const res = await db.put(doc as never);
  return { ...doc, _rev: res.rev };
}

export async function removeImage(db: DB, id: string): Promise<void> {
  try {
    const cur = await db.get(id);
    await db.remove(cur._id, cur._rev);
  } catch (e) {
    if ((e as { status?: number }).status !== 404) throw e;
  }
}

export async function getImageBlob(db: DB, id: string, which: "file" | "thumb"): Promise<Blob | null> {
  try {
    const b = await db.getAttachment(id, which);
    return b as Blob;
  } catch {
    return null;
  }
}

// ---------------- Übersetzungen ----------------

export async function saveTranslation(db: DB, tr: TranslationDoc, dev: DeviceInfo): Promise<TranslationDoc> {
  const doc = { ...tr, schemaVersion: SCHEMA_VERSION, ...meta(dev) };
  const res = await db.put(doc as never);
  return { ...doc, _rev: res.rev };
}

export function newTranslation(recipe: RecipeDoc, lang: string, dev: DeviceInfo, parts: Partial<TranslationDoc> = {}): TranslationDoc {
  const now = nowIso();
  return {
    _id: translationId(recipe._id, lang),
    type: "translation",
    recipeId: recipe._id,
    lang,
    title: recipe.title,
    description: recipe.description,
    ingredients: recipe.ingredients.map((i) => ({ id: i.id, name: i.name, ...(i.note ? { note: i.note } : {}) })),
    steps: recipe.steps.map((s) => ({ id: s.id, text: s.text })),
    notes: recipe.notes,
    auto: false,
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    updatedBy: dev.id,
    updatedByName: dev.name,
    basedOnRev: textFingerprint(recipe),
    ...parts,
  };
}

// ---------------- Einkaufsliste ----------------

export async function addToShopping(db: DB, drafts: ShopDraft[], existing: readonly ShopItemDoc[], dev: DeviceInfo): Promise<{ updated: number; created: number }> {
  const plan = planAddToList(existing, drafts);
  for (const u of plan.updates) {
    await updateDoc<ShopItemDoc>(db, u.id, dev, (d) => {
      d.amount = u.amount;
      d.unit = u.unit;
      d.recipeRefs = u.recipeRefs;
      if (u.note) d.note = u.note;
    });
  }
  const now = nowIso();
  const base = Math.max(0, ...existing.map((e) => e.sortKey)) + 1;
  const docs: ShopItemDoc[] = plan.creates.map((c, i) => ({
    _id: newShopId(),
    type: "shop",
    name: c.name,
    amount: c.amount,
    unit: c.unit,
    checked: false,
    ...(c.note ? { note: c.note } : {}),
    recipeRefs: c.recipeRefs,
    sortKey: base + i,
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    ...meta(dev),
  }));
  if (docs.length) await db.bulkDocs(docs as never);
  return { updated: plan.updates.length, created: docs.length };
}

export async function addManualShopItem(db: DB, name: string, amount: number | null, unit: string | null, existing: readonly ShopItemDoc[], dev: DeviceInfo) {
  const n = name.trim();
  if (!n) throw new Error("Bitte einen Namen eingeben.");
  return addToShopping(db, [{ name: n, amount, unit, recipeRefs: [] }], existing, dev);
}

export const toggleShopItem = (db: DB, id: string, dev: DeviceInfo) =>
  updateDoc<ShopItemDoc>(db, id, dev, (d) => {
    d.checked = !d.checked;
  });

export const editShopItem = (db: DB, id: string, patch: Partial<Pick<ShopItemDoc, "name" | "amount" | "unit" | "note">>, dev: DeviceInfo) =>
  updateDoc<ShopItemDoc>(db, id, dev, (d) => Object.assign(d, patch));

export async function removeShopItems(db: DB, items: readonly ShopItemDoc[]): Promise<void> {
  if (!items.length) return;
  await db.bulkDocs(items.map((i) => ({ _id: i._id, _rev: i._rev, _deleted: true })) as never);
}

/** Führt gleiche offene Einträge zusammen. Gibt die Anzahl entfernter Doppelungen zurück. */
export async function mergeShoppingDuplicates(db: DB, items: readonly ShopItemDoc[], dev: DeviceInfo): Promise<number> {
  const open = items.filter((i) => !i.checked);
  const merged = mergeDrafts(open.map((i) => ({ name: i.name, amount: i.amount, unit: i.unit, note: i.note, recipeRefs: i.recipeRefs })));
  const removed = open.length - merged.length;
  if (removed === 0) return 0;
  await removeShopItems(db, open);
  const base = Math.max(0, ...items.map((e) => e.sortKey)) + 1;
  const now = nowIso();
  await db.bulkDocs(
    merged.map((c, i) => ({
      _id: newShopId(), type: "shop", name: c.name, amount: c.amount, unit: c.unit, checked: false,
      ...(c.note ? { note: c.note } : {}), recipeRefs: c.recipeRefs, sortKey: base + i,
      schemaVersion: SCHEMA_VERSION, createdAt: now, ...meta(dev),
    })) as never,
  );
  return removed;
}

// ---------------- Essensplan ----------------

/** Trägt ein Gericht ein: aus der Sammlung (`recipeId` und aktueller Titel) oder frei (nur Name). */
export async function addPlanEntry(db: DB, draft: PlanDraft, existing: readonly PlanEntryDoc[], dev: DeviceInfo): Promise<PlanEntryDoc> {
  const c = cleanPlanDraft(draft);
  const now = nowIso();
  const doc: PlanEntryDoc = {
    _id: newPlanId(),
    type: "plan",
    date: c.date,
    slot: c.slot,
    ...(c.recipeId ? { recipeId: c.recipeId } : {}),
    title: c.title,
    ...(c.note ? { note: c.note } : {}),
    sortKey: nextSortKey(existing, c.date, c.slot),
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    ...meta(dev),
  };
  const res = await db.put(doc as never);
  return { ...doc, _rev: res.rev };
}

/** Ändert Name (nur bei freien Gerichten) und Hinweis. Ein Rezepteintrag behält den gemerkten Titel. */
export const editPlanEntry = (db: DB, id: string, patch: { title?: string; note?: string }, dev: DeviceInfo) =>
  updateDoc<PlanEntryDoc>(db, id, dev, (d) => {
    if (patch.title !== undefined && !d.recipeId) {
      const c = cleanPlanDraft({ date: d.date, slot: d.slot, title: patch.title });
      d.title = c.title;
    }
    if (patch.note !== undefined) {
      const c = cleanPlanDraft({ date: d.date, slot: d.slot, title: d.title, note: patch.note });
      if (c.note) d.note = c.note;
      else delete d.note;
    }
  });

function checkTarget(date: string, slot: PlanSlot): void {
  if (!isDateKey(date)) throw new Error("Bitte einen gültigen Tag wählen.");
  if (!isPlanSlot(slot)) throw new Error("Bitte eine Mahlzeit wählen.");
}

/** Verschiebt auf einen anderen Tag und/oder eine andere Mahlzeit (ans Ende dort). */
export async function movePlanEntry(db: DB, id: string, date: string, slot: PlanSlot, existing: readonly PlanEntryDoc[], dev: DeviceInfo): Promise<PlanEntryDoc> {
  checkTarget(date, slot);
  const cur = existing.find((e) => e._id === id);
  // Gleiches Ziel: nichts schreiben (keine unnötige neue Fassung)
  if (cur && cur.date === date && cur.slot === slot) return cur;
  return updateDoc<PlanEntryDoc>(db, id, dev, (d) => {
    d.date = date;
    d.slot = slot;
    d.sortKey = nextSortKey(existing, date, slot, id);
  });
}

/** Legt eine Kopie auf einem anderen Tag und/oder bei einer anderen Mahlzeit an. */
export function copyPlanEntry(db: DB, entry: PlanEntryDoc, date: string, slot: PlanSlot, existing: readonly PlanEntryDoc[], dev: DeviceInfo) {
  checkTarget(date, slot);
  return addPlanEntry(db, { date, slot, recipeId: entry.recipeId ?? null, title: entry.title, note: entry.note ?? null }, existing, dev);
}

export async function removePlanEntries(db: DB, items: readonly PlanEntryDoc[]): Promise<void> {
  if (!items.length) return;
  await db.bulkDocs(items.map((i) => ({ _id: i._id, _rev: i._rev, _deleted: true })) as never);
}

/** Entfernt alle Einträge im Zeitraum (beide Grenzen eingeschlossen). Gibt die Anzahl zurück. */
export async function clearPlanRange(db: DB, from: string, to: string, existing: readonly PlanEntryDoc[]): Promise<number> {
  const items = entriesInRange(existing, from, to);
  await removePlanEntries(db, items);
  return items.length;
}
