import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TranslateError, translateErrorText, translateTexts, translationCharacters } from "../src/lib/translate.js";

const DICT: Record<string, string> = {
  flour: "Mehl",
  butter: "Butter",
  "Whisk the eggs. Bake until golden.": "Die Eier verquirlen. Backen, bis es goldbraun ist.",
  "1 cup flour, sifted": "1 Tasse Mehl, gesiebt",
};

function mockFetch(handler: (q: string, url: URL) => unknown | Promise<unknown>) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const body = await handler(url.searchParams.get("q") ?? "", url);
    if (body instanceof Response) return body;
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

const ok = (t: string) => ({ responseData: { translatedText: t }, responseStatus: 200 });

beforeEach(() => {
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("translateTexts (Anfragen ersetzt, kein Netz)", () => {
  it("übersetzt in der Reihenfolge der Texte, sendet Gleiches nur einmal und meldet den Fortschritt", async () => {
    const calls = mockFetch((q) => ok(DICT[q] ?? `?${q}`));
    const progress: [number, number][] = [];
    const out = await translateTexts(["flour", "", "350", "butter", "flour", "Whisk the eggs. Bake until golden."], "en", "de", {
      onProgress: (d, t) => progress.push([d, t]),
    });
    expect(out).toEqual(["Mehl", "", "350", "Butter", "Mehl", "Die Eier verquirlen. Backen, bis es goldbraun ist."]);
    expect(calls.length).toBe(3);
    expect(progress[0]).toEqual([0, 3]);
    expect(progress[progress.length - 1]).toEqual([3, 3]);
  });

  it("sendet ohne Cookies und ohne Referrer, nur an den Dienst, mit Sprachpaar und optionaler Adresse", async () => {
    const calls = mockFetch((q) => ok(DICT[q] ?? q));
    await translateTexts(["flour"], "en", "de", { email: "koch@beispiel.de" });
    const c = calls[0]!;
    expect(c.url.host).toBe("api.mymemory.translated.net");
    expect(c.url.searchParams.get("langpair")).toBe("en|de");
    expect(c.url.searchParams.get("de")).toBe("koch@beispiel.de");
    expect(c.init?.credentials).toBe("omit");
    expect(c.init?.referrerPolicy).toBe("no-referrer");
    const calls2 = mockFetch((q) => ok(q));
    await translateTexts(["flour"], "en", "de");
    expect(calls2[0]!.url.searchParams.has("de")).toBe(false);
  });

  it("säubert geschützte Leerzeichen in den Antworten", async () => {
    mockFetch((q) => ok(DICT[q] ?? q));
    expect(await translateTexts(["1 cup flour, sifted"], "en", "de")).toEqual(["1 Tasse Mehl, gesiebt"]);
  });

  it("liefert bei erreichtem Tageslimit nichts zurück und meldet es", async () => {
    let n = 0;
    mockFetch((q) => (++n > 1 ? { responseData: { translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY" }, responseStatus: 429, quotaFinished: true } : ok(DICT[q] ?? q)));
    const err = await translateTexts(["flour", "butter", "Bake until golden."], "en", "de", { concurrency: 1 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TranslateError);
    expect((err as TranslateError).kind).toBe("quota");
    expect(translateErrorText(err)).toContain("Tageslimit");
    expect(translateErrorText(err)).toContain("E-Mail-Adresse");
    expect(translateErrorText(err, { hasEmail: true })).not.toContain("E-Mail-Adresse");
  });

  it("meldet HTTP 429 als Tageslimit und wiederholt es nicht", async () => {
    const calls = mockFetch(() => new Response("zu viele", { status: 429 }));
    const err = await translateTexts(["flour"], "en", "de").catch((e: unknown) => e);
    expect((err as TranslateError).kind).toBe("quota");
    expect(calls.length).toBe(1);
  });

  it("wiederholt eine kurze Störung einmal", async () => {
    let n = 0;
    const calls = mockFetch((q) => (++n === 1 ? new Response("Fehler", { status: 503 }) : ok(DICT[q] ?? q)));
    expect(await translateTexts(["flour"], "en", "de")).toEqual(["Mehl"]);
    expect(calls.length).toBe(2);
  });

  it("gibt nach zwei Störungen auf, ohne Teilergebnis", async () => {
    mockFetch(() => new Response("Fehler", { status: 500 }));
    const err = await translateTexts(["flour"], "en", "de").catch((e: unknown) => e);
    expect((err as TranslateError).kind).toBe("service");
    expect(translateErrorText(err)).toContain("nichts gespeichert");
  });

  it("meldet eine abgelehnte E-Mail-Adresse", async () => {
    mockFetch(() => ({ responseData: { translatedText: "" }, responseStatus: 403, responseDetails: "INVALID EMAIL PROVIDED" }));
    const err = await translateTexts(["flour"], "en", "de", { email: "a@b.de" }).catch((e: unknown) => e);
    expect((err as TranslateError).kind).toBe("email");
  });

  it("bricht auf Wunsch ab und sendet danach nichts mehr", async () => {
    const ctrl = new AbortController();
    const calls = mockFetch((q) => {
      ctrl.abort();
      return ok(DICT[q] ?? q);
    });
    const err = await translateTexts(["flour", "butter", "Bake until golden.", "Whisk the eggs."], "en", "de", { signal: ctrl.signal, concurrency: 1 }).catch((e: unknown) => e);
    expect((err as TranslateError).kind).toBe("cancelled");
    expect(calls.length).toBeLessThanOrEqual(2);
  });

  it("sendet offline gar nichts", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const calls = mockFetch((q) => ok(q));
    const err = await translateTexts(["flour"], "en", "de").catch((e: unknown) => e);
    expect((err as TranslateError).kind).toBe("offline");
    expect(calls.length).toBe(0);
  });

  it("sendet nichts, wenn es nichts zu übersetzen gibt, und lehnt gleiche Sprachen ab", async () => {
    const calls = mockFetch((q) => ok(q));
    expect(await translateTexts(["", "12"], "en", "de")).toEqual(["", "12"]);
    expect(calls.length).toBe(0);
    const err = await translateTexts(["Mehl"], "de", "de").catch((e: unknown) => e);
    expect((err as TranslateError).kind).toBe("language");
  });

  it("zählt die Zeichen, die gesendet würden", () => {
    expect(translationCharacters(["flour", "flour", "12", "butter"])).toBe("flour".length + "butter".length);
  });
});
