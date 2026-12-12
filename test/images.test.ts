import { afterEach, describe, expect, it, vi } from "vitest";
import { placeholderHue, placeholderLetter } from "../src/lib/placeholder.js";
import { downloadSuggestion, parseSuggestions, searchSuggestions, searchTermFor, sourceOf, suggestionUrl } from "../src/lib/wikimedia.js";

const page = (title: string, over: Record<string, unknown> = {}) => ({
  title,
  imageinfo: [{
    thumburl: `https://upload.wikimedia.org/thumb/${encodeURIComponent(title)}/800px-x.jpg`,
    descriptionurl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
    mime: "image/jpeg", width: 2400, height: 1600,
    extmetadata: {
      Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:X">Max &amp; Moritz</a>' },
      LicenseShortName: { value: "CC BY-SA 4.0" },
      LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" },
    },
    ...over,
  }],
});

describe("Bildvorschläge (Wikimedia Commons)", () => {
  it("baut aus dem Rezeptnamen einen Suchbegriff", () => {
    expect(searchTermFor("Omas klassischer Käsekuchen (Rezept)")).toBe("Käsekuchen");
    expect(searchTermFor("  Spaghetti Carbonara!  ")).toBe("Spaghetti Carbonara");
    expect(searchTermFor("")).toBe("");
  });

  it("fragt nur Bilddateien ab und sendet keine Anmeldedaten", () => {
    const u = new URL(suggestionUrl("Lasagne"));
    expect(u.origin).toBe("https://commons.wikimedia.org");
    expect(u.searchParams.get("gsrsearch")).toBe("Lasagne filetype:bitmap");
    expect(u.searchParams.get("origin")).toBe("*");
  });

  it("behält brauchbare Fotos und liest Urheber und Lizenz", () => {
    const json = { query: { pages: { "1": page("File:Käsekuchen auf Teller.jpg") } } };
    const [s] = parseSuggestions(json);
    expect(s?.title).toBe("Käsekuchen auf Teller");
    expect(s?.author).toBe("Max & Moritz");
    expect(s?.license).toBe("CC BY-SA 4.0");
    expect(s?.licenseUrl).toBe("https://creativecommons.org/licenses/by-sa/4.0");
    expect(sourceOf(s!)).toMatchObject({ kind: "search", provider: "Wikimedia Commons", license: "CC BY-SA 4.0", author: "Max & Moritz" });
  });

  it("sortiert Logos, Karten, kleine, hochformatige und Nicht-JPEG-Bilder aus", () => {
    const json = {
      query: {
        pages: {
          a: page("File:Gut.jpg"),
          b: page("File:Logo Restaurant.jpg"),
          c: page("File:Karte Region.jpg"),
          d: page("File:Klein.jpg", { width: 500, height: 400 }),
          e: page("File:Hochkant.jpg", { width: 900, height: 1600 }),
          f: page("File:Grafik.png", { mime: "image/png" }),
          g: page("File:Panorama.jpg", { width: 5000, height: 1000 }),
          h: { title: "File:Ohne Info.jpg" },
          i: page("File:Unsicher.jpg", { thumburl: "http://example.com/x.jpg" }),
        },
      },
    };
    expect(parseSuggestions(json).map((s) => s.title)).toEqual(["Gut"]);
  });

  it("begrenzt die Zahl der Vorschläge und verträgt leere Antworten", () => {
    const pages = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [String(i), page(`File:Foto ${i}.jpg`)]));
    expect(parseSuggestions({ query: { pages } }, 12)).toHaveLength(12);
    expect(parseSuggestions({})).toEqual([]);
    expect(parseSuggestions(null)).toEqual([]);
  });
});

describe("Bildvorschläge laden", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sucht ohne Cookies und ohne Referrer und wertet die Antwort aus", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ query: { pages: { "1": page("File:Pizza.jpg") } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await searchSuggestions("Pizza");
    expect(r.map((s) => s.title)).toEqual(["Pizza"]);
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
  });

  it("sucht bei leerem Begriff gar nicht erst", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await searchSuggestions("   ")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("meldet Fehler der Schnittstelle", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 503 })));
    await expect(searchSuggestions("Pizza")).rejects.toThrow("HTTP 503");
  });

  it("lädt das gewählte Bild und lehnt Antworten ohne Bild ab", async () => {
    const s = parseSuggestions({ query: { pages: { "1": page("File:Pizza.jpg") } } })[0]!;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["x"], { type: "image/jpeg" }), { status: 200 })));
    expect((await downloadSuggestion(s)).type).toBe("image/jpeg");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["<html>"], { type: "text/html" }), { status: 200 })));
    await expect(downloadSuggestion(s)).rejects.toThrow("kein Bild");
  });
});

describe("Standardbild", () => {
  it("Farbton ist stabil und liegt im warmen Bereich", () => {
    expect(placeholderHue("Käsekuchen")).toBe(placeholderHue("Käsekuchen"));
    for (const t of ["Käsekuchen", "Lasagne", "Apfelstrudel", "", "ß"]) {
      const h = placeholderHue(t);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(150);
    }
    expect(placeholderHue("Käsekuchen")).not.toBe(placeholderHue("Lasagne"));
  });

  it("Buchstabe ist der erste Buchstabe oder die erste Ziffer, groß geschrieben", () => {
    expect(placeholderLetter("käsekuchen")).toBe("K");
    expect(placeholderLetter("  ?! 7-Minuten-Ei")).toBe("7");
    expect(placeholderLetter("")).toBe("•");
    expect(placeholderLetter("ärmel")).toBe("Ä");
  });
});
