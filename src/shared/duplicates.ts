/**
 * Duplikaterkennung: Titel-Ähnlichkeit, Zutaten-Überlappung, identische Quelle.
 */
import type { RecipeDoc } from "./model.js";
import { ingredientKey, jaccard, normalizeText, stringSimilarity, tokenize } from "./text.js";

export interface RecipeLike {
  _id?: string;
  title: string;
  ingredients: { name: string }[];
  source?: { url?: string };
}

export interface DuplicateMatch {
  id: string;
  title: string;
  score: number;
  level: "sicher" | "wahrscheinlich" | "möglich";
  reasons: string[];
}

export function normalizeUrl(u: string | undefined): string {
  if (!u) return "";
  try {
    const url = new URL(u);
    url.hash = "";
    const drop: string[] = [];
    url.searchParams.forEach((_v, k) => {
      if (/^(utm_|fbclid|gclid|ref$)/i.test(k)) drop.push(k);
    });
    for (const k of drop) url.searchParams.delete(k);
    return (url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/+$/, "") + url.search).toLowerCase();
  } catch {
    return u.trim().toLowerCase();
  }
}

const TITLE_STOP = new Set(["von", "vom", "mit", "und", "nach", "art", "a", "the", "of", "and", "with", "style", "der", "die", "das", "fur", "aus", "im", "in", "a la"]);

/** Wortbasierte Titelähnlichkeit (reihenfolgeunabhängig, tolerant bei Endungen). */
export function titleTokenSimilarity(a: string, b: string): number {
  const A = tokenize(a).filter((w) => !TITLE_STOP.has(w));
  const B = tokenize(b).filter((w) => !TITLE_STOP.has(w));
  if (!A.length || !B.length) return 0;
  const used = new Set<number>();
  let m = 0;
  for (const x of A) {
    const j = B.findIndex((y, i) => !used.has(i) && (x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)))));
    if (j >= 0) {
      used.add(j);
      m++;
    }
  }
  return (2 * m) / (A.length + B.length);
}

export function compareRecipes(a: RecipeLike, b: RecipeLike): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const ua = normalizeUrl(a.source?.url);
  const ub = normalizeUrl(b.source?.url);
  if (ua && ua === ub) return { score: 1, reasons: ["gleiche Quelle (URL)"] };

  const titleSim = Math.max(stringSimilarity(a.title, b.title), titleTokenSimilarity(a.title, b.title));
  const sameTitle = normalizeText(a.title) !== "" && normalizeText(a.title) === normalizeText(b.title);
  const ia = a.ingredients.map((i) => ingredientKey(i.name)).filter(Boolean);
  const ib = b.ingredients.map((i) => ingredientKey(i.name)).filter(Boolean);
  const ingSim = ia.length && ib.length ? jaccard(ia, ib) : null;

  let score: number;
  if (ingSim === null) score = titleSim * 0.9;
  else score = titleSim * 0.45 + ingSim * 0.55;
  if (sameTitle) {
    reasons.push("gleicher Titel");
    score = Math.max(score, ingSim === null || ingSim >= 0.3 ? 0.9 : 0.75);
  } else if (titleSim >= 0.8) reasons.push("sehr ähnlicher Titel");
  if (ingSim !== null && ingSim >= 0.7) reasons.push(`${Math.round(ingSim * 100)} % gleiche Zutaten`);
  return { score: Math.min(1, score), reasons };
}

export function findDuplicates(
  candidate: RecipeLike,
  existing: readonly RecipeDoc[],
  threshold = 0.7,
): DuplicateMatch[] {
  const out: DuplicateMatch[] = [];
  for (const r of existing) {
    if (candidate._id && r._id === candidate._id) continue;
    const { score, reasons } = compareRecipes(candidate, r);
    if (score >= threshold) {
      out.push({
        id: r._id,
        title: r.title,
        score,
        level: score >= 0.95 ? "sicher" : score >= 0.85 ? "wahrscheinlich" : "möglich",
        reasons,
      });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
