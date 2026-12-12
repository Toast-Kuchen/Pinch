/**
 * Rezepte als JSON im Feld „Rezepttext“ (schema.org/Recipe), z. B. von einer KI aus einem Link, Foto oder PDF erzeugt.
 * Ein Objekt, eine Liste oder ein Objekt mit mehreren Rezepten; auch in einem Codeblock oder mit Text davor und danach.
 */
import type { RecipeDraft } from "./recipeText.js";
import { recipeFromSchemaOrg } from "./schemaorg.js";

export type RecipeJsonResult = { ok: true; drafts: RecipeDraft[] } | { ok: false; message: string };

/** Die Warnung, die jedes Rezept aus einem KI-Text bekommt: KIs können Angaben verändern oder weglassen. */
export const AI_JSON_WARNING =
  "Das Rezept stammt aus einem JSON-Text (z. B. von einer KI). Bitte Zutaten, Mengen, Zeiten und Schritte mit der Quelle vergleichen: Eine KI kann Angaben verändern oder weglassen.";

/** Findet den JSON-Text: der ganze Text, ein Codeblock oder die äußersten Klammern. `null`: der Text meint kein JSON. */
export function extractJsonText(input: string): string | null {
  const t = input.trim();
  // „[Rezept] Kuchen“ ist Text, kein JSON: nach der Klammer muss ein JSON-Zeichen folgen
  const jsonStart = /^[[{]\s*["{[\]}]/;
  if (jsonStart.test(t)) return t;
  const fence = /```[a-z-]*\s*\n?([\s\S]*?)```/i.exec(t);
  if (fence && jsonStart.test((fence[1] ?? "").trim())) return (fence[1] ?? "").trim();
  // Text vor und nach dem JSON: nur, wenn ein Recipe-Typ oder typische Felder darin stehen
  if (/"@type"\s*:\s*(?:\[\s*)?"[^"]*Recipe"|"recipeIngredient"|"recipeInstructions"/i.test(t)) {
    const start = t.search(/[[{]/);
    const end = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (start >= 0 && end > start) return t.slice(start, end + 1);
  }
  return null;
}

function isRecipeNode(o: Record<string, unknown>): boolean {
  const t = o["@type"];
  const types = (Array.isArray(t) ? t : t === undefined ? [] : [t]).map(String);
  if (types.some((x) => /(^|[/#])Recipe$/i.test(x))) return true;
  // ohne @type, aber mit den typischen Feldern (KIs lassen den Typ manchmal weg)
  return o["recipeIngredient"] !== undefined || o["recipeInstructions"] !== undefined;
}

/** Alle Rezept-Objekte in beliebig verschachteltem JSON (Liste, @graph, ItemList, Umschlag-Objekt), in der Reihenfolge des Textes. */
export function findRecipeNodes(json: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let visited = 0;
  const walk = (n: unknown, depth: number): void => {
    if (depth > 6 || ++visited > 2000 || n === null || typeof n !== "object") return;
    if (Array.isArray(n)) {
      for (const x of n) walk(x, depth + 1);
      return;
    }
    const o = n as Record<string, unknown>;
    if (isRecipeNode(o)) {
      out.push(o);
      return;
    }
    for (const v of Object.values(o)) walk(v, depth + 1);
  };
  walk(json, 0);
  return out;
}

/**
 * Wertet JSON im Text aus. `null`: Der Text ist kein JSON, die übliche Textauswertung läuft.
 * Sonst die Entwürfe oder eine verständliche Fehlermeldung (kaputtes JSON, kein Rezept darin).
 */
export function parseRecipeJson(input: string, opts: { language?: string } = {}): RecipeJsonResult | null {
  const raw = extractJsonText(input);
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    return {
      ok: false,
      message: `Der Text sieht nach JSON aus, ist aber nicht lesbar (${(e as Error).message}). Bitte die KI das JSON vollständig ausgeben lassen, ohne Kürzungen und ohne Erklärungen im Codeblock.`,
    };
  }
  const nodes = findRecipeNodes(json);
  if (!nodes.length) return { ok: false, message: "Im JSON wurde kein Rezept gefunden (erwartet wird schema.org/Recipe mit „recipeIngredient“ und „recipeInstructions“)." };
  const drafts = nodes.map((n) => {
    const { draft } = recipeFromSchemaOrg(n);
    if (opts.language) draft.language = opts.language;
    draft.warnings.unshift(AI_JSON_WARNING);
    if (!draft.title) draft.warnings.push("Das Rezept hat keinen Namen („name“).");
    return draft;
  });
  return { ok: true, drafts };
}
