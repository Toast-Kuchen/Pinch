/** Textwerkzeuge für Suche, Duplikaterkennung und Parser. */

/** Kleinschreibung, Diakritika entfernen, ß -> ss, nur Buchstaben/Ziffern/Leerzeichen. */
export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(input: string): string[] {
  const n = normalizeText(input);
  return n ? n.split(" ") : [];
}

/** Sehr einfacher Stemmer für Deutsch/Englisch (Plural-/Flexionsendungen). */
const IRREGULAR: Record<string, string> = { eier: "ei", eiern: "ei", nusse: "nuss", nussen: "nuss", kase: "kase", mandeln: "mandel", apfel: "apfel" };

export function stem(word: string): string {
  const w = IRREGULAR[word] ?? word;
  if (w !== word) return w;
  if (w.length <= 4) return w;
  for (const suf of ["ern", "en", "er", "es", "ies", "n", "e", "s"]) {
    if (w.endsWith(suf) && w.length - suf.length >= 4) {
      return suf === "ies" ? w.slice(0, -3) + "y" : w.slice(0, -suf.length);
    }
  }
  return w;
}

/** Levenshtein-Distanz (iterativ, O(n*m)). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min((cur[j - 1] ?? 0) + 1, (prev[j] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Ähnlichkeit 0..1 auf Basis der Levenshtein-Distanz. */
export function stringSimilarity(a: string, b: string): number {
  const x = normalizeText(a);
  const y = normalizeText(b);
  if (!x && !y) return 1;
  if (!x || !y) return 0;
  return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

/** Jaccard-Ähnlichkeit zweier Mengen. */
export function jaccard<T>(a: Iterable<T>, b: Iterable<T>): number {
  const A = new Set(a);
  const B = new Set(b);
  if (A.size === 0 && B.size === 0) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Normalisiert Zutatennamen für Vergleich/Zusammenführung ("Zwiebeln" ≈ "Zwiebel"). */
export function ingredientKey(name: string): string {
  const toks = tokenize(name).filter((t) => !["frisch", "frische", "frischer", "fresh", "bio", "and", "und"].includes(t));
  return toks.map(stem).join(" ");
}

/**
 * Kurzer Anzeigetext für einen Link: der Domainname ohne "www." (und ohne Pfad).
 * Das Linkziel bleibt die volle Adresse; lange Adressen mit Kennungen sprengen sonst die Zeile.
 * Keine gültige Adresse: der Text unverändert.
 */
export function linkLabel(url: string): string {
  const raw = url.trim();
  try {
    const host = new URL(raw).hostname.replace(/^www\./i, "");
    return host || raw;
  } catch {
    return raw;
  }
}
