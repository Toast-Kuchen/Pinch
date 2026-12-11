/**
 * Schema-Versionierung und Validierung.
 * Jedes Dokument trägt `schemaVersion`. Beim Lesen wird älteres JSON auf den
 * aktuellen Stand gebracht (siehe docs/Datenmodell). Neuere Versionen werden nie überschrieben.
 */
import { idType } from "./ids.js";
import { SCHEMA_VERSION, type RecipeDoc } from "./model.js";

type AnyRecord = Record<string, unknown>;

/** Migrationsschritte: Index = Ausgangsversion. */
const STEPS: ((doc: AnyRecord) => AnyRecord)[] = [
  // v0 -> v1: Dokumente ohne schemaVersion (Vorabversionen) erhalten Pflichtfelder
  (d) => {
    const type = idType(String(d["_id"] ?? ""));
    if (type === "recipe") {
      d["description"] ??= "";
      d["language"] ??= "und";
      d["categoryIds"] ??= [];
      d["favorite"] ??= false;
      d["servings"] ??= null;
      d["times"] ??= {};
      d["ingredients"] ??= [];
      d["steps"] ??= [];
      d["source"] ??= { kind: "manual" };
      d["coverImageId"] ??= null;
      d["imageIds"] ??= [];
      d["notes"] ??= "";
    }
    return d;
  },
];

export function needsMigration(doc: AnyRecord): boolean {
  const v = typeof doc["schemaVersion"] === "number" ? (doc["schemaVersion"] as number) : 0;
  return v < SCHEMA_VERSION;
}

/** Gibt eine migrierte Kopie zurück. Dokumente mit neuerer Version bleiben unangetastet. */
export function migrateDoc<T extends AnyRecord>(input: T): T {
  const doc: AnyRecord = { ...input };
  let v = typeof doc["schemaVersion"] === "number" ? (doc["schemaVersion"] as number) : 0;
  if (v >= SCHEMA_VERSION) return input;
  while (v < SCHEMA_VERSION) {
    const step = STEPS[v];
    if (!step) break;
    step(doc);
    v++;
    doc["schemaVersion"] = v;
  }
  return doc as T;
}

/** Prüft ein Rezept vor dem Speichern; Rückgabe = Fehlermeldungen (leer = gültig). */
export function validateRecipe(r: Partial<RecipeDoc>): string[] {
  const errs: string[] = [];
  if (!r.title || !r.title.trim()) errs.push("Der Titel fehlt.");
  if (r.servings != null && (!Number.isFinite(r.servings) || r.servings <= 0)) errs.push("Die Portionenzahl muss größer als 0 sein.");
  for (const [i, ing] of (r.ingredients ?? []).entries()) {
    if (!ing.name.trim()) errs.push(`Zutat ${i + 1} hat keinen Namen.`);
    if (ing.amount != null && (!Number.isFinite(ing.amount) || ing.amount < 0)) errs.push(`Zutat ${i + 1}: ungültige Menge.`);
  }
  return errs;
}
