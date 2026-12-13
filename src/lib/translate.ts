/**
 * Automatische Übersetzung ins Deutsche – nur auf Tippen des Nutzers (Regel 7 in CLAUDE.md).
 *
 * Datenschutz: Beim Übersetzen geht der Text des Rezepts (Titel, Beschreibung, Zutatennamen, Schritte, Notizen,
 * Abschnittsnamen) direkt vom Gerät an den Dienst MyMemory (translated.net). Es gibt keinen eigenen Server. Mengen,
 * Bilder und andere Rezepte werden nicht gesendet. Eine freiwillig eingetragene E-Mail-Adresse geht als Kennung mit.
 * Anfragen laufen ohne Cookies und ohne Referrer. Das Ergebnis wird lokal als Übersetzung gespeichert.
 */
import {
  MYMEMORY_DAILY_CHARS,
  MYMEMORY_MAX_BYTES,
  assembleTranslation,
  myMemoryUrl,
  parseMyMemory,
  planTranslation,
} from "@rezept/shared";

export type TranslateErrorKind = "offline" | "quota" | "email" | "language" | "service" | "cancelled";

export class TranslateError extends Error {
  readonly kind: TranslateErrorKind;
  constructor(kind: TranslateErrorKind, message: string) {
    super(message);
    this.name = "TranslateError";
    this.kind = kind;
  }
}

export interface TranslateOptions {
  email?: string;
  signal?: AbortSignal;
}

/** Ein Übersetzungsdienst. Weitere Dienste lassen sich hier ergänzen, ohne die Oberfläche zu ändern. */
export interface TranslateProvider {
  id: string;
  name: string;
  /** Anzeigename der Betreiber-Adresse (für den Hinweis, wohin der Text geht) */
  host: string;
  /** größte Anfrage in Bytes */
  maxBytes: number;
  dailyChars: { anonymous: number; withEmail: number };
  translate(text: string, from: string, to: string, opts: TranslateOptions): Promise<string>;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });

/** fetch mit Zeitlimit; ein Abbruch durch den Nutzer wird vom Zeitlimit unterschieden. */
async function timedFetch(url: string, ms: number, signal?: AbortSignal): Promise<Response> {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, ms);
  const onAbort = () => ctl.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetch(url, { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
  } catch (e) {
    if (signal?.aborted) throw new TranslateError("cancelled", "Abgebrochen.");
    if (timedOut) throw new TranslateError("service", "Der Übersetzungsdienst antwortet nicht.");
    throw new TranslateError("service", `Der Übersetzungsdienst ist nicht erreichbar (${(e as Error).message}).`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export const myMemory: TranslateProvider = {
  id: "mymemory",
  name: "MyMemory",
  host: "translated.net",
  maxBytes: MYMEMORY_MAX_BYTES,
  dailyChars: MYMEMORY_DAILY_CHARS,
  async translate(text, from, to, { email, signal }) {
    let last: TranslateError | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal?.aborted) throw new TranslateError("cancelled", "Abgebrochen.");
      if (attempt > 0) await sleep(700, signal);
      try {
        const res = await timedFetch(myMemoryUrl(text, from, to, email), 15000, signal);
        if (res.status === 429) throw new TranslateError("quota", "Tageslimit des Dienstes erreicht.");
        if (!res.ok) throw new TranslateError("service", `Der Dienst meldet einen Fehler (${res.status}).`);
        const json: unknown = await res.json().catch(() => null);
        const r = parseMyMemory(json);
        if (r.ok) return r.text;
        throw new TranslateError(r.kind, r.detail);
      } catch (e) {
        if (!(e instanceof TranslateError)) throw e;
        // nur kurze Störungen wiederholen; Limit, Adresse, Sprache und Abbruch nicht
        if (e.kind !== "service") throw e;
        last = e;
      }
    }
    throw last ?? new TranslateError("service", "Der Übersetzungsdienst antwortet nicht.");
  },
};

export interface TranslateTextsOptions extends TranslateOptions {
  provider?: TranslateProvider;
  /** Fortschritt: erledigte und alle Anfragen */
  onProgress?: (done: number, total: number) => void;
  concurrency?: number;
}

/** Wie viele Zeichen ein Lauf an den Dienst schickt (für den Hinweis auf das Tageslimit). */
export function translationCharacters(texts: readonly string[], provider: TranslateProvider = myMemory): number {
  return planTranslation(texts, provider.maxBytes).characters;
}

/**
 * Übersetzt alle Texte (Reihenfolge bleibt). Alles oder nichts: bei jedem Fehler oder Abbruch wird nichts zurückgegeben.
 * Leere Texte und reine Zahlen werden nicht gesendet, gleiche Texte nur einmal.
 */
export async function translateTexts(texts: readonly string[], from: string, to: string, o: TranslateTextsOptions = {}): Promise<string[]> {
  const provider = o.provider ?? myMemory;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new TranslateError("offline", "Keine Internetverbindung.");
  }
  if (from === to) throw new TranslateError("language", "Quell- und Zielsprache sind gleich.");
  const plan = planTranslation(texts, provider.maxBytes);
  const results: string[] = new Array<string>(plan.jobs.length).fill("");
  const total = plan.jobs.length;
  let next = 0;
  let done = 0;
  let failure: unknown = null;
  o.onProgress?.(0, total);
  const worker = async () => {
    while (failure === null) {
      if (o.signal?.aborted) { failure = new TranslateError("cancelled", "Abgebrochen."); return; }
      const k = next++;
      if (k >= total) return;
      try {
        results[k] = await provider.translate(plan.jobs[k]!, from, to, { email: o.email, signal: o.signal });
      } catch (e) {
        failure ??= e;
        return;
      }
      done++;
      o.onProgress?.(done, total);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 3, total) }, worker));
  if (failure !== null) throw failure;
  return assembleTranslation(texts, plan, results);
}

/** Verständliche deutsche Meldung zu einem Fehler. */
export function translateErrorText(e: unknown, opts: { hasEmail?: boolean; langName?: string } = {}): string {
  if (!(e instanceof TranslateError)) return `Die Übersetzung ist fehlgeschlagen: ${(e as Error)?.message ?? "unbekannter Fehler"}. Es wurde nichts gespeichert.`;
  switch (e.kind) {
    case "offline":
      return "Keine Internetverbindung. Zum Übersetzen braucht die App einmal das Netz; die fertige Übersetzung funktioniert danach auch offline.";
    case "quota":
      return opts.hasEmail
        ? "Das Tageslimit des Übersetzungsdienstes ist erreicht. Es wurde nichts gespeichert. Bitte morgen noch einmal versuchen."
        : "Das Tageslimit des Übersetzungsdienstes ist erreicht. Es wurde nichts gespeichert. Bitte morgen noch einmal versuchen oder unter „Mehr“ eine E-Mail-Adresse eintragen (dann sind es etwa zehnmal so viele Zeichen pro Tag).";
    case "email":
      return "Der Dienst hat die E-Mail-Adresse abgelehnt. Bitte unter „Mehr“ prüfen. Es wurde nichts gespeichert.";
    case "language":
      return `Diese Sprache${opts.langName ? ` (${opts.langName})` : ""} kann der Dienst nicht ins Deutsche übersetzen. Es wurde nichts gespeichert.`;
    case "cancelled":
      return "Übersetzung abgebrochen. Es wurde nichts gespeichert.";
    default:
      return "Der Übersetzungsdienst antwortet nicht oder meldet einen Fehler. Es wurde nichts gespeichert. Bitte später noch einmal versuchen.";
  }
}
