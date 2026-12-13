import { newItemId, newRecipeId } from "./ids.js";

/** Aktuelle Schema-Version aller Dokumente (siehe migrate.ts). */
export const SCHEMA_VERSION = 1;

export interface BaseDoc {
  _id: string;
  _rev?: string;
  _deleted?: boolean;
  _conflicts?: string[];
  /** Version des Dokumentschemas */
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  /** Geräte-ID des letzten Bearbeiters */
  updatedBy: string;
  /** Anzeigename des Geräts (nur zur Darstellung in Konflikten) */
  updatedByName?: string;
}

export interface Ingredient {
  id: string;
  /** Menge; null = ohne Mengenangabe (z. B. "Salz") */
  amount: number | null;
  /** Obergrenze bei Bereichen ("2-3") */
  amountMax?: number | null;
  /** kanonischer Einheitenschlüssel (siehe units.ts) oder null */
  unit: string | null;
  name: string;
  note?: string;
  /** Zwischenüberschrift, z. B. "Für den Teig" */
  group?: string;
}

export interface Step {
  id: string;
  text: string;
  group?: string;
}

export type SourceKind = "manual" | "photo" | "image" | "pdf" | "web" | "text" | "other";

export interface RecipeSource {
  kind: SourceKind;
  url?: string;
  title?: string;
  author?: string;
  note?: string;
  importedAt?: string;
}

export interface RecipeTimes {
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  restMinutes?: number | null;
  totalMinutes?: number | null;
}

export interface RecipeDoc extends BaseDoc {
  type: "recipe";
  title: string;
  description: string;
  /** Originalsprache (ISO 639-1, "und" = unbekannt) */
  language: string;
  categoryIds: string[];
  favorite: boolean;
  servings: number | null;
  times: RecipeTimes;
  ingredients: Ingredient[];
  steps: Step[];
  source: RecipeSource;
  coverImageId: string | null;
  imageIds: string[];
  notes: string;
  /**
   * Eigene Schlagworte (von Hand ergänzt). Fehlt das Feld, gibt es keine. Gespeichert werden nur die EINGRIFFE
   * in die automatischen Schlagworte (siehe tags.ts), nie die berechneten selbst: So ziehen neue Regeln und
   * Titeländerungen weiter nach, und unberührte Rezepte bleiben Byte für Byte gleich (keine Scheinkonflikte).
   */
  extraTags?: string[];
  /** Von Hand entfernte automatische Schlagworte (Anzeigenamen, Vergleich ohne Groß-/Kleinschreibung). Fehlt das Feld, wurde nichts entfernt. */
  hiddenTags?: string[];
}

export interface TranslationIngredient {
  id: string; // = Ingredient.id des Originals
  name: string;
  note?: string;
  unit?: string | null;
}

export interface TranslationDoc extends BaseDoc {
  type: "translation";
  recipeId: string;
  lang: string;
  title: string;
  description: string;
  ingredients: TranslationIngredient[];
  steps: { id: string; text: string }[];
  notes: string;
  /** Übersetzte Abschnittsnamen (Original → Übersetzung), z. B. „For the dough“ → „Für den Teig“; fehlt bei älteren Übersetzungen */
  groups?: Record<string, string>;
  /** true = maschinell erzeugt und seither nicht von Hand bearbeitet */
  auto: boolean;
  provider?: string;
  /** Fingerabdruck des übersetzten Originaltexts (siehe translation.ts); weicht er ab, wurde das Original danach geändert */
  basedOnRev?: string;
}

export interface CategoryDoc extends BaseDoc {
  type: "category";
  name: string;
  sortOrder: number;
}

export interface ImageSource {
  kind: "upload" | "camera" | "web" | "search" | "scan";
  provider?: string;
  url?: string;
  pageUrl?: string;
  title?: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
}

export interface ImageDoc extends BaseDoc {
  type: "image";
  recipeId: string | null;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  source: ImageSource;
  /** Anhänge: "file" (Original, max. 1600 px) und "thumb" (400 px) */
  _attachments?: Record<string, unknown>;
}

export interface ShopItemDoc extends BaseDoc {
  type: "shop";
  name: string;
  amount: number | null;
  unit: string | null;
  checked: boolean;
  note?: string;
  /** Rezepte, aus denen der Eintrag stammt */
  recipeRefs: { id: string; title: string }[];
  sortKey: number;
}

/** Mahlzeit eines Tages im Essensplan */
export type PlanSlot = "fruehstueck" | "mittag" | "abend";

/**
 * Ein Gericht im Wochenplan (pro Telefon, wird nicht abgeglichen, nur mit der Sicherung gesichert).
 * Entweder zeigt `recipeId` auf ein Rezept der Sammlung, oder es ist ein freies Gericht (nur `title`).
 */
export interface PlanEntryDoc extends BaseDoc {
  type: "plan";
  /** Kalendertag im Format JJJJ-MM-TT (ohne Uhrzeit, ohne Zeitzone) */
  date: string;
  slot: PlanSlot;
  /** Rezept der Sammlung; fehlt bei freien Gerichten */
  recipeId?: string;
  /** Freier Name, oder bei einem Rezept der Titel zum Zeitpunkt des Eintragens (für den Fall, dass das Rezept später gelöscht wird) */
  title: string;
  note?: string;
  /** Reihenfolge innerhalb derselben Mahlzeit */
  sortKey: number;
}

export type AnyDoc = RecipeDoc | TranslationDoc | CategoryDoc | ImageDoc | ShopItemDoc | PlanEntryDoc;

export function nowIso(): string {
  return new Date().toISOString();
}

export function emptyRecipe(deviceId: string, language = "de"): RecipeDoc {
  const now = nowIso();
  return {
    _id: newRecipeId(),
    type: "recipe",
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    updatedBy: deviceId,
    title: "",
    description: "",
    language,
    categoryIds: [],
    favorite: false,
    servings: 4,
    times: {},
    ingredients: [],
    steps: [],
    source: { kind: "manual" },
    coverImageId: null,
    imageIds: [],
    notes: "",
  };
}

export function emptyIngredient(): Ingredient {
  return { id: newItemId(), amount: null, unit: null, name: "" };
}

export function emptyStep(): Step {
  return { id: newItemId(), text: "" };
}
