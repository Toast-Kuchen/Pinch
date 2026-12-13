/**
 * ID-Konventionen. Alle Dokumente liegen in EINER Datenbank ("rezepte");
 * der Dokumenttyp ergibt sich aus dem Präfix der _id.
 */
export const ID_PREFIX = {
  recipe: "recipe:",
  category: "category:",
  image: "image:",
  shop: "shop:",
  translation: "translation:",
  plan: "plan:",
} as const;

export type DocType = keyof typeof ID_PREFIX;

/** UUID v4 – nutzt crypto.randomUUID, sonst getRandomValues (z. B. unsicherer Kontext). */
export function uuid(): string {
  const c: Crypto | undefined = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") {
    c.getRandomValues(b);
  } else {
    for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  }
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const newRecipeId = (): string => ID_PREFIX.recipe + uuid();
export const newCategoryId = (): string => ID_PREFIX.category + uuid();
export const newImageId = (): string => ID_PREFIX.image + uuid();
export const newShopId = (): string => ID_PREFIX.shop + uuid();
export const newPlanId = (): string => ID_PREFIX.plan + uuid();
/** Kurze ID für Zutaten/Schritte innerhalb eines Rezepts. */
export const newItemId = (): string => uuid().slice(0, 8);

export function translationId(recipeId: string, lang: string): string {
  return `${ID_PREFIX.translation}${recipeId.slice(ID_PREFIX.recipe.length)}:${lang.toLowerCase()}`;
}

export function idType(id: string): DocType | null {
  for (const [k, p] of Object.entries(ID_PREFIX)) {
    if (id.startsWith(p)) return k as DocType;
  }
  return null;
}
