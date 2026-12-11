/**
 * Einheiten: Normalisierung, Umrechnung innerhalb einer Familie, Anzeige.
 * Unbekannte Einheiten werden NICHT als Einheit erkannt (sie bleiben Teil des Namens).
 */

export interface UnitDef {
  key: string;
  family: string;
  /** Faktor zur Basiseinheit der Familie */
  factor: number;
  label: string;
  plural?: string;
  aliases: string[];
}

function simple(key: string, label: string, plural: string, aliases: string[]): UnitDef {
  return { key, family: key, factor: 1, label, plural, aliases: [key, ...aliases] };
}

const DEFS: UnitDef[] = [
  { key: "g", family: "mass", factor: 1, label: "g", aliases: ["g", "gr", "gr.", "gramm", "gramme", "gram", "grams"] },
  { key: "kg", family: "mass", factor: 1000, label: "kg", aliases: ["kg", "kilo", "kilos", "kilogramm", "kilogram", "kilograms"] },
  { key: "mg", family: "mass", factor: 0.001, label: "mg", aliases: ["mg", "milligramm"] },
  { key: "oz", family: "mass", factor: 28.3495, label: "oz", aliases: ["oz", "oz.", "ounce", "ounces"] },
  { key: "lb", family: "mass", factor: 453.592, label: "lb", aliases: ["lb", "lbs", "lb.", "pound", "pounds"] },
  { key: "pfd", family: "mass", factor: 500, label: "Pfd.", aliases: ["pfd", "pfd.", "pfund"] },
  { key: "ml", family: "volume", factor: 1, label: "ml", aliases: ["ml", "milliliter", "millilitre", "milliliters", "millilitres"] },
  { key: "cl", family: "volume", factor: 10, label: "cl", aliases: ["cl", "zentiliter", "centiliter"] },
  { key: "dl", family: "volume", factor: 100, label: "dl", aliases: ["dl", "deziliter", "deciliter"] },
  { key: "l", family: "volume", factor: 1000, label: "l", aliases: ["l", "liter", "litre", "liters", "litres", "ltr", "ltr."] },
  { key: "cup", family: "volume", factor: 240, label: "cup", plural: "cups", aliases: ["cup", "cups", "c."] },
  { key: "floz", family: "volume", factor: 29.5735, label: "fl oz", aliases: ["floz", "fl.oz", "fl.oz."] },
  { key: "tl", family: "spoon", factor: 1, label: "TL", aliases: ["tl", "tl.", "teelöffel", "teeloeffel", "tsp", "tsp.", "teaspoon", "teaspoons"] },
  { key: "el", family: "spoon", factor: 3, label: "EL", aliases: ["el", "el.", "esslöffel", "essloeffel", "eßlöffel", "tbsp", "tbsp.", "tbs", "tbs.", "tablespoon", "tablespoons"] },
  simple("msp", "Msp.", "Msp.", ["msp.", "messerspitze", "messerspitzen"]),
  simple("prise", "Prise", "Prisen", ["prisen", "pinch", "pinches"]),
  simple("stk", "Stück", "Stück", ["stk.", "stück", "stueck", "stücke", "st.", "pcs", "pc", "piece", "pieces"]),
  simple("pck", "Pck.", "Pck.", ["pck.", "packung", "packungen", "päckchen", "paeckchen", "pkg", "pkg.", "pkt", "pkt.", "package", "packages", "pack", "packs"]),
  simple("dose", "Dose", "Dosen", ["dosen", "can", "cans", "tin", "tins"]),
  simple("glas", "Glas", "Gläser", ["gläser", "glaeser", "jar", "jars"]),
  simple("bund", "Bund", "Bund", ["bunde", "bündel", "bunch", "bunches"]),
  simple("zehe", "Zehe", "Zehen", ["zehen", "clove", "cloves"]),
  simple("scheibe", "Scheibe", "Scheiben", ["scheiben", "slice", "slices"]),
  simple("zweig", "Zweig", "Zweige", ["zweige", "sprig", "sprigs"]),
  simple("stange", "Stange", "Stangen", ["stangen", "stalk", "stalks", "stick", "sticks"]),
  simple("blatt", "Blatt", "Blätter", ["blätter", "blaetter", "leaf", "leaves"]),
  simple("handvoll", "Handvoll", "Handvoll", ["handful", "handfuls"]),
  simple("wuerfel", "Würfel", "Würfel", ["würfel", "cube", "cubes"]),
  simple("kopf", "Kopf", "Köpfe", ["köpfe", "koepfe", "head", "heads"]),
  simple("knolle", "Knolle", "Knollen", ["knollen"]),
  simple("becher", "Becher", "Becher", ["cup.", "tub", "tubs"]),
  simple("tasse", "Tasse", "Tassen", ["tassen"]),
  simple("schuss", "Schuss", "Schuss", ["schuß", "dash", "dashes", "splash"]),
  simple("spritzer", "Spritzer", "Spritzer", []),
  simple("tropfen", "Tropfen", "Tropfen", ["drop", "drops"]),
  simple("tuete", "Tüte", "Tüten", ["tüte", "tüten", "tuete", "bag", "bags"]),
  simple("flasche", "Flasche", "Flaschen", ["flaschen", "bottle", "bottles"]),
];

/** Alle bekannten Einheiten (für Auswahllisten). */
export const UNITS: readonly UnitDef[] = DEFS;

const ALIAS = new Map<string, UnitDef>();
for (const d of DEFS) for (const a of d.aliases) ALIAS.set(a.toLowerCase(), d);
const BY_KEY = new Map<string, UnitDef>(DEFS.map((d) => [d.key, d]));

/** Liefert die Einheitendefinition zu einem Alias ("Esslöffel" -> el) oder undefined. */
export function lookupUnit(raw: string | null | undefined): UnitDef | undefined {
  if (!raw) return undefined;
  const k = raw.trim().toLowerCase();
  return ALIAS.get(k) ?? ALIAS.get(k.replace(/\.$/, ""));
}

/** Kanonischer Schlüssel oder null, wenn die Zeichenkette keine bekannte Einheit ist. */
export function normalizeUnit(raw: string | null | undefined): string | null {
  return lookupUnit(raw)?.key ?? null;
}

export function unitDef(key: string | null | undefined): UnitDef | undefined {
  return key ? BY_KEY.get(key) : undefined;
}

/** Familie für Zusammenführung: keine Einheit == Stück. */
export function unitFamily(key: string | null | undefined): string {
  if (!key) return "stk";
  return BY_KEY.get(key)?.family ?? `x:${key}`;
}

export function unitLabel(key: string | null | undefined, amount: number | null = null): string {
  if (!key) return "";
  const d = BY_KEY.get(key);
  if (!d) return key;
  if (d.plural && amount !== null && amount > 1) return d.plural;
  return d.label;
}

/** Rechnet innerhalb derselben Familie um; null, wenn nicht möglich. */
export function convertAmount(amount: number, from: string | null, to: string | null): number | null {
  if (from === to) return amount;
  const a = from ? BY_KEY.get(from) : undefined;
  const b = to ? BY_KEY.get(to) : undefined;
  if (!a || !b || a.family !== b.family) return null;
  return (amount * a.factor) / b.factor;
}

/** Wählt eine "schöne" Einheit (1500 g -> 1,5 kg; 0,25 kg -> 250 g). */
export function prettifyQuantity(amount: number, unit: string | null): { amount: number; unit: string | null } {
  const d = unit ? BY_KEY.get(unit) : undefined;
  if (!d) return { amount, unit };
  if (d.family === "mass") {
    const g = amount * d.factor;
    if (unit === "oz" || unit === "lb" || unit === "pfd") return { amount, unit };
    if (Math.abs(g) >= 1000) return { amount: g / 1000, unit: "kg" };
    if (Math.abs(g) < 1 && Math.abs(g) > 0) return { amount: g * 1000, unit: "mg" };
    return { amount: g, unit: "g" };
  }
  if (d.family === "volume") {
    if (unit === "cup" || unit === "floz") return { amount, unit };
    const ml = amount * d.factor;
    if (Math.abs(ml) >= 1000) return { amount: ml / 1000, unit: "l" };
    if (unit === "l") return { amount: ml, unit: "ml" };
    return { amount, unit };
  }
  return { amount, unit };
}
