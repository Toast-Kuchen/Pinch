/**
 * Übersetzungsdienst MyMemory (api.mymemory.translated.net): Adresse bauen und Antwort auswerten.
 * Reine Funktionen ohne Netz; der Abruf steht in src/lib/translate.ts.
 *
 * Grenzen des kostenlosen Dienstes (Stand 12/2026): eine Anfrage höchstens 500 Bytes, ohne Schlüssel etwa 5.000 Zeichen
 * pro Tag, mit freiwilliger E-Mail-Adresse (Parameter „de“) etwa 50.000.
 */

export const MYMEMORY_URL = "https://api.mymemory.translated.net/get";
/** Sicherheitsabstand zu den 500 Bytes, die der Dienst pro Anfrage erlaubt. */
export const MYMEMORY_MAX_BYTES = 450;
export const MYMEMORY_DAILY_CHARS = { anonymous: 5000, withEmail: 50000 };

/** Einfache Prüfung einer E-Mail-Adresse (nur gegen Tippfehler, keine Zustellprüfung). */
export function isPlausibleEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
}

/** Adresse einer Anfrage. Quellsprache „und“ (unbekannt) wird dem Dienst zur Erkennung überlassen. */
export function myMemoryUrl(text: string, from: string, to: string, email?: string): string {
  const src = !from || from === "und" ? "Autodetect" : from;
  let url = `${MYMEMORY_URL}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${src}|${to}`)}`;
  if (email && isPlausibleEmail(email)) url += `&de=${encodeURIComponent(email.trim())}`;
  return url;
}

export type MyMemoryResult =
  | { ok: true; text: string }
  | { ok: false; kind: "quota" | "email" | "language" | "service"; detail: string };

/**
 * Wertet die Antwort aus. Bei erreichtem Tageslimit steckt die Warnung des Dienstes im Feld translatedText;
 * sie darf nie als Übersetzung gespeichert werden.
 */
export function parseMyMemory(json: unknown): MyMemoryResult {
  const o = (json && typeof json === "object" ? json : {}) as {
    responseData?: { translatedText?: unknown };
    responseStatus?: unknown;
    responseDetails?: unknown;
    quotaFinished?: unknown;
  };
  const text = o.responseData?.translatedText;
  const details = typeof o.responseDetails === "string" ? o.responseDetails : "";
  const status = Number(o.responseStatus ?? 200);
  const warning = typeof text === "string" && /MYMEMORY WARNING/i.test(text);
  if (o.quotaFinished === true || status === 429 || warning || /ALL AVAILABLE FREE TRANSLATIONS/i.test(details)) {
    return { ok: false, kind: "quota", detail: details || (warning ? String(text) : "Tageslimit erreicht") };
  }
  if (status !== 200) {
    if (/EMAIL/i.test(details)) return { ok: false, kind: "email", detail: details };
    if (/LANGUAGE|DISTINCT/i.test(details)) return { ok: false, kind: "language", detail: details };
    return { ok: false, kind: "service", detail: details || `Status ${status}` };
  }
  if (typeof text !== "string" || !text.trim()) return { ok: false, kind: "service", detail: "leere Antwort" };
  return { ok: true, text };
}
