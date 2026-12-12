/**
 * Übernahme von schema.org/Recipe (JSON-LD) – die zuverlässigste Quelle beim Webseitenimport.
 */
import type { DraftIngredient, RecipeDraft } from "./recipeText.js";
import { parseIngredientLine } from "./quantity.js";
import { detectLanguage } from "./lang.js";

/** ISO-8601-Dauer ("PT1H30M", "P0DT45M") in Minuten. */
export function parseIsoDuration(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(v.trim());
  if (!m) return null;
  const [, d, h, mi, s] = m;
  const total = Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(mi ?? 0) + Math.round(Number(s ?? 0) / 60);
  return total > 0 ? total : null;
}

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function text(v: unknown): string {
  if (typeof v === "string") return decodeEntities(v).replace(/\s+/g, " ").trim();
  if (v && typeof v === "object" && "name" in v) return text((v as { name: unknown }).name);
  return "";
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
}

function stripTags(s: string): string {
  const noBlocks = s.replace(/<\/?(?:br|p|div|li|ul|ol|h[1-6])\b[^>]*>/gi, " ");
  return decodeEntities(noBlocks.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

function instructionSteps(v: unknown): { text: string; group?: string }[] {
  const out: { text: string; group?: string }[] = [];
  const walk = (node: unknown, group?: string): void => {
    if (node === null || node === undefined) return;
    if (typeof node === "string") {
      // Manche Seiten liefern einen String mit Zeilenumbrüchen
      for (const part of node.split(/\r?\n+/)) {
        const t = stripTags(part).replace(/^\d+[.)]\s*/, "");
        if (t) out.push({ text: t, ...(group ? { group } : {}) });
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((n) => walk(n, group));
      return;
    }
    if (typeof node === "object") {
      const o = node as Record<string, unknown>;
      const type = asArray(o["@type"] as string | string[]).join(",");
      if (/HowToSection/i.test(type) || (o["itemListElement"] && !o["text"])) {
        walk(o["itemListElement"], text(o["name"]) || group);
      } else {
        const t = text(o["text"]) || text(o["name"]);
        if (t) out.push({ text: stripTags(t), ...(group ? { group } : {}) });
      }
    }
  };
  walk(v);
  return out;
}

function parseYield(v: unknown): number | null {
  for (const item of asArray(v as unknown)) {
    const s = typeof item === "number" ? String(item) : typeof item === "string" ? item : "";
    const m = /(\d+)/.exec(s);
    if (m) return Number(m[1]);
  }
  return null;
}

function imageUrls(v: unknown): string[] {
  const out: string[] = [];
  for (const i of asArray(v as unknown)) {
    if (typeof i === "string") out.push(i);
    else if (i && typeof i === "object") {
      const o = i as Record<string, unknown>;
      const u = (o["url"] ?? o["contentUrl"]) as unknown;
      if (typeof u === "string") out.push(u);
    }
  }
  return out;
}

/** Findet das erste Recipe-Objekt in beliebig verschachteltem JSON-LD (inkl. @graph). */
export function findRecipeNode(json: unknown): Record<string, unknown> | null {
  const stack: unknown[] = [json];
  while (stack.length) {
    const n = stack.shift();
    if (Array.isArray(n)) {
      stack.push(...n);
    } else if (n && typeof n === "object") {
      const o = n as Record<string, unknown>;
      const t = asArray(o["@type"] as string | string[]).map(String);
      if (t.some((x) => /(^|[/#])Recipe$/i.test(x))) return o;
      if (o["@graph"]) stack.push(o["@graph"]);
    }
  }
  return null;
}

export interface SchemaOrgResult {
  draft: RecipeDraft;
  imageCandidates: string[];
}

export function recipeFromSchemaOrg(node: Record<string, unknown>, pageUrl?: string): SchemaOrgResult {
  const ingredientLines = asArray(node["recipeIngredient"] ?? node["ingredients"]).map((x) => text(x)).filter(Boolean);
  const steps = instructionSteps(node["recipeInstructions"]);
  const authorNode = asArray(node["author"] as unknown)[0];
  const title = text(node["name"]);
  const description = stripTags(typeof node["description"] === "string" ? (node["description"] as string) : "");
  const category = [...asArray(node["recipeCategory"] as string | string[]), ...asArray(node["recipeCuisine"] as string | string[])]
    .map((c) => text(c))
    .filter(Boolean);
  const prep = parseIsoDuration(node["prepTime"]);
  const cook = parseIsoDuration(node["cookTime"]);
  const total = parseIsoDuration(node["totalTime"]);
  const langRaw = typeof node["inLanguage"] === "string" ? (node["inLanguage"] as string).slice(0, 2).toLowerCase() : "";
  const language = langRaw || detectLanguage([title, ...ingredientLines, ...steps.map((s) => s.text)].join(" "));
  const url = pageUrl ?? (typeof node["url"] === "string" && /^https?:\/\//i.test(node["url"]) ? (node["url"] as string) : undefined);

  // schema.org kennt keine Zutatengruppen: Ein Eintrag ohne Menge mit Doppelpunkt am Ende („Für den Teig:“) leitet eine Gruppe ein
  let group: string | undefined;
  const ingredients: DraftIngredient[] = [];
  for (const l of ingredientLines) {
    const p = parseIngredientLine(l);
    if (p.amount === null && !p.unit && /[:：]\s*$/.test(l) && l.split(/\s+/).length <= 7) {
      group = l.replace(/[:：]\s*$/, "").trim() || undefined;
      continue;
    }
    ingredients.push({ amount: p.amount, amountMax: p.amountMax ?? null, unit: p.unit, name: p.name, note: p.note, raw: p.raw, ...(group ? { group } : {}) });
  }

  const draft: RecipeDraft = {
    title,
    description,
    language,
    servings: parseYield(node["recipeYield"]),
    times: { prepMinutes: prep, cookMinutes: cook, totalMinutes: total },
    ingredients,
    steps,
    categories: category,
    source: { kind: url ? "web" : "text", url, author: text(authorNode) || undefined, title: title || undefined },
    warnings: [],
    confidence: 0.95,
  };
  if (!draft.ingredients.length) draft.warnings.push("Keine Zutaten gefunden.");
  if (!draft.steps.length) draft.warnings.push("Keine Zubereitungsschritte gefunden.");
  return { draft, imageCandidates: imageUrls(node["image"]) };
}
