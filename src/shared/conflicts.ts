/**
 * Konfliktbehandlung: Vergleich zweier Dokumentversionen auf Feldebene.
 * Die Auswahl der Auflösung trifft immer der Mensch – nur inhaltlich identische
 * Versionen werden automatisch zusammengeführt (dabei geht nichts verloren).
 */

/** Felder, die keine inhaltliche Änderung darstellen. */
export const META_FIELDS = new Set([
  "_id", "_rev", "_conflicts", "_revisions", "_attachments", "_deleted", "_revs_info", "_local_seq",
  "updatedAt", "updatedBy", "updatedByName",
]);

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .filter((k) => o[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Gleicher Inhalt (Metafelder ignoriert)? */
export function contentEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (META_FIELDS.has(k)) continue;
    if (stable(a[k]) !== stable(b[k])) return false;
  }
  return true;
}

export interface FieldDiff {
  field: string;
  current: unknown;
  other: unknown;
}

/** Felder, in denen sich die aktuelle (Gewinner-)Version und die Konfliktversion unterscheiden. */
export function diffFields(current: Record<string, unknown>, other: Record<string, unknown>): FieldDiff[] {
  const keys = [...new Set([...Object.keys(current), ...Object.keys(other)])].sort();
  const out: FieldDiff[] = [];
  for (const k of keys) {
    if (META_FIELDS.has(k)) continue;
    if (stable(current[k]) !== stable(other[k])) out.push({ field: k, current: current[k], other: other[k] });
  }
  return out;
}

export type Choice = "current" | "other";

/**
 * Baut die aufgelöste Version: Basis ist die aktuelle Version; für jedes Feld mit
 * Choice "other" wird der Wert der Konfliktversion übernommen.
 */
export function buildResolved(
  current: Record<string, unknown>,
  other: Record<string, unknown>,
  choices: Record<string, Choice>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...current };
  for (const [field, choice] of Object.entries(choices)) {
    if (META_FIELDS.has(field)) continue;
    if (choice === "other") {
      if (field in other) out[field] = other[field];
      else delete out[field];
    }
  }
  return out;
}

/** Menschenlesbare Feldnamen für die Konfliktansicht. */
export const FIELD_LABELS: Record<string, string> = {
  title: "Titel",
  description: "Beschreibung",
  language: "Sprache",
  categoryIds: "Kategorien",
  extraTags: "Eigene Schlagworte",
  hiddenTags: "Entfernte Schlagworte",
  favorite: "Favorit",
  servings: "Portionen",
  times: "Zeiten",
  ingredients: "Zutaten",
  steps: "Zubereitung",
  source: "Quelle",
  coverImageId: "Titelbild",
  imageIds: "Bilder",
  notes: "Notizen",
  name: "Name",
  amount: "Menge",
  unit: "Einheit",
  checked: "Abgehakt",
  note: "Hinweis",
  recipeRefs: "Rezepte",
  sortOrder: "Reihenfolge",
  sortKey: "Reihenfolge",
  date: "Tag",
  slot: "Mahlzeit",
  recipeId: "Rezept",
  lang: "Sprache",
  auto: "Maschinell übersetzt",
  groups: "Abschnittsnamen",
  mime: "Dateityp",
};

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}
