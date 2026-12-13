import { describe, expect, it } from "vitest";
import { isPlausibleEmail, myMemoryUrl, parseMyMemory } from "./mymemory.js";

describe("MyMemory: Adresse", () => {
  it("kodiert Text und Sprachpaar", () => {
    const u = myMemoryUrl("Mix the flour & butter.", "en", "de");
    expect(u.startsWith("https://api.mymemory.translated.net/get?q=")).toBe(true);
    expect(u).toContain("q=Mix%20the%20flour%20%26%20butter.");
    expect(u).toContain("langpair=en%7Cde");
    expect(u).not.toContain("&de=");
  });

  it("überlässt unbekannte Quellsprachen dem Dienst", () => {
    expect(myMemoryUrl("Hello", "und", "de")).toContain("langpair=Autodetect%7Cde");
    expect(myMemoryUrl("Hello", "", "de")).toContain("langpair=Autodetect%7Cde");
  });

  it("hängt die E-Mail-Adresse nur an, wenn sie plausibel ist", () => {
    expect(myMemoryUrl("Hi", "en", "de", " koch@beispiel.de ")).toContain("&de=koch%40beispiel.de");
    expect(myMemoryUrl("Hi", "en", "de", "kein-mail")).not.toContain("&de=");
    expect(myMemoryUrl("Hi", "en", "de", "")).not.toContain("&de=");
  });

  it("prüft E-Mail-Adressen grob", () => {
    expect(isPlausibleEmail("a@b.de")).toBe(true);
    expect(isPlausibleEmail("a b@c.de")).toBe(false);
    expect(isPlausibleEmail("a@b")).toBe(false);
  });
});

describe("MyMemory: Antwort", () => {
  it("liest eine gute Antwort", () => {
    expect(parseMyMemory({ responseData: { translatedText: "Mehl" }, responseStatus: 200 })).toEqual({ ok: true, text: "Mehl" });
    expect(parseMyMemory({ responseData: { translatedText: "Mehl" }, responseStatus: "200" })).toEqual({ ok: true, text: "Mehl" });
  });

  it("erkennt das Tageslimit, auch wenn die Warnung als Übersetzung kommt", () => {
    const warn = "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY. NEXT AVAILABLE IN 05 HOURS";
    expect(parseMyMemory({ responseData: { translatedText: warn }, responseStatus: 200 })).toMatchObject({ ok: false, kind: "quota" });
    expect(parseMyMemory({ responseData: { translatedText: "x" }, quotaFinished: true, responseStatus: 200 })).toMatchObject({ ok: false, kind: "quota" });
    expect(parseMyMemory({ responseData: { translatedText: "x" }, responseStatus: 429 })).toMatchObject({ ok: false, kind: "quota" });
  });

  it("unterscheidet abgelehnte Adresse, Sprachfehler und sonstige Fehler", () => {
    expect(parseMyMemory({ responseData: { translatedText: "" }, responseStatus: 403, responseDetails: "INVALID EMAIL PROVIDED" })).toMatchObject({ ok: false, kind: "email" });
    expect(parseMyMemory({ responseData: { translatedText: "" }, responseStatus: 403, responseDetails: "PLEASE SELECT TWO DISTINCT LANGUAGES" })).toMatchObject({ ok: false, kind: "language" });
    expect(parseMyMemory({ responseData: { translatedText: "" }, responseStatus: 500, responseDetails: "kaputt" })).toMatchObject({ ok: false, kind: "service" });
    expect(parseMyMemory({ responseData: {}, responseStatus: 200 })).toMatchObject({ ok: false, kind: "service" });
    expect(parseMyMemory(null)).toMatchObject({ ok: false, kind: "service" });
  });
});
