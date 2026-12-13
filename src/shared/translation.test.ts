import { describe, expect, it } from "vitest";
import { emptyRecipe } from "./model.js";
import {
  assembleTranslation, autoTranslationParts, autoTranslationTexts, cleanTranslated, hasLetters, planTranslation,
  splitForTranslation, textFingerprint, translatableGroups, translatableTexts, translationOutdated, translationParts, utf8Length,
} from "./translation.js";

function r() {
  const x = emptyRecipe("dev");
  x.title = "Pancakes";
  x.description = "Fluffy";
  x.ingredients = [
    { id: "a", amount: 2, unit: "cup", name: "flour", note: "sifted" },
    { id: "b", amount: 1, unit: null, name: "egg" },
  ];
  x.steps = [{ id: "s1", text: "Mix." }, { id: "s2", text: "Fry." }];
  return x;
}

describe("translation", () => {
  it("sammelt Texte und setzt sie zurück", () => {
    const x = r();
    const texts = translatableTexts(x);
    expect(texts).toEqual(["Pancakes", "Fluffy", "", "flour", "egg", "sifted", "", "Mix.", "Fry."]);
    const out = ["Pfannkuchen", "Luftig", "", "Mehl", "Ei", "gesiebt", "", "Verrühren.", "Braten."];
    const p = translationParts(x, out);
    expect(p.title).toBe("Pfannkuchen");
    expect(p.ingredients).toEqual([{ id: "a", name: "Mehl", note: "gesiebt" }, { id: "b", name: "Ei" }]);
    expect(p.steps.map((s) => s.text)).toEqual(["Verrühren.", "Braten."]);
  });
  it("fällt bei leeren Ergebnissen auf das Original zurück und prüft die Länge", () => {
    const x = r();
    const p = translationParts(x, new Array(9).fill(""));
    expect(p.title).toBe("Pancakes");
    expect(p.steps[0]?.text).toBe("Mix.");
    expect(() => translationParts(x, ["a"])).toThrow();
  });
  it("erkennt Änderungen am Originaltext, aber nicht an Metadaten", () => {
    const x = r();
    const t = { basedOnRev: textFingerprint(x) };
    expect(translationOutdated({ ...x, favorite: true, servings: 9 }, t)).toBe(false);
    expect(translationOutdated({ ...x, title: "Waffles" }, t)).toBe(true);
    expect(translationOutdated(x, {})).toBe(false);
  });
});

describe("automatische Übersetzung: Häppchen", () => {
  it("zählt Bytes, nicht Zeichen", () => {
    expect(utf8Length("abc")).toBe(3);
    expect(utf8Length("äöü")).toBe(6);
    expect(utf8Length("€")).toBe(3);
    expect(utf8Length("🍰")).toBe(4);
  });

  it("lässt kurze Texte ganz und trennt keine Dezimalzahlen", () => {
    const c = splitForTranslation("Add 1.5 cups of milk. Stir well.", 450);
    expect(c).toEqual([{ text: "Add 1.5 cups of milk. Stir well.", tail: "" }]);
  });

  it("teilt lange Texte an Satzgrenzen in Häppchen innerhalb der Grenze und stellt sie wieder her", () => {
    const text = "Whisk the eggs until pale. Fold in the flour gently. Bake for twenty minutes. Let it cool before slicing.";
    const chunks = splitForTranslation(text, 50);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(utf8Length(c.text)).toBeLessThanOrEqual(50);
    expect(chunks.map((c) => c.text + c.tail).join("")).toBe(text);
  });

  it("hält Absätze getrennt und merkt sich den Leerraum dazwischen", () => {
    const chunks = splitForTranslation("First part.\n\nSecond part.", 450);
    expect(chunks).toEqual([
      { text: "First part.", tail: "\n\n" },
      { text: "Second part.", tail: "" },
    ]);
  });

  it("schneidet einen zu langen Satz an Leerzeichen und zerreißt keine Umlaute", () => {
    const sentence = "Äpfel ".repeat(40).trim();
    const chunks = splitForTranslation(sentence, 60);
    for (const c of chunks) expect(utf8Length(c.text)).toBeLessThanOrEqual(60);
    expect(chunks.map((c) => c.text).join(" ")).toBe(sentence);
    const noSpaces = splitForTranslation("ä".repeat(100), 30);
    for (const c of noSpaces) expect(utf8Length(c.text)).toBeLessThanOrEqual(30);
    expect(noSpaces.map((c) => c.text).join("")).toBe("ä".repeat(100));
  });

  it("erkennt Texte ohne Buchstaben", () => {
    expect(hasLetters("350")).toBe(false);
    expect(hasLetters("–")).toBe(false);
    expect(hasLetters("2 EL")).toBe(true);
    expect(hasLetters("Éclair")).toBe(true);
  });
});

describe("automatische Übersetzung: planen und zusammensetzen", () => {
  it("sendet nichts für Leeres und Zahlen und gleiche Texte nur einmal", () => {
    const texts = ["Butter", "", "12", "Butter", "Mix well."];
    const plan = planTranslation(texts);
    expect(plan.jobs).toEqual(["Butter", "Mix well."]);
    expect(plan.chunks[1]).toBeNull();
    expect(plan.chunks[2]).toBeNull();
    expect(plan.characters).toBe("Butter".length + "Mix well.".length);
  });

  it("setzt Antworten in der Reihenfolge der Originale zusammen und lässt Ausgelassenes unverändert", () => {
    const texts = ["Butter", "", "12", "Butter", "Mix well.\n\nBake it."];
    const plan = planTranslation(texts);
    const dict: Record<string, string> = { Butter: "Butter", "Mix well.": "Gut verrühren.", "Bake it.": "Backen." };
    const results = plan.jobs.map((j) => dict[j] ?? "?");
    expect(assembleTranslation(texts, plan, results)).toEqual(["Butter", "", "12", "Butter", "Gut verrühren.\n\nBacken."]);
  });

  it("fällt bei einer leeren Antwort auf den Originaltext zurück und prüft die Länge", () => {
    const plan = planTranslation(["Salt"]);
    expect(assembleTranslation(["Salt"], plan, [""])).toEqual(["Salt"]);
    expect(() => assembleTranslation(["Salt"], plan, [])).toThrow();
  });

  it("säubert Antworten: geschützte Leerzeichen und HTML-Zeichen", () => {
    expect(cleanTranslated("1\u00a0Tasse Mehl,\u202fgesiebt")).toBe("1 Tasse Mehl, gesiebt");
    expect(cleanTranslated("Omas &quot;beste&quot; Kekse &amp; Co. &#39;lecker&#39; &#x27;")).toBe("Omas \"beste\" Kekse & Co. 'lecker' '");
    expect(cleanTranslated("&amp;quot;")).toBe("&quot;");
    expect(cleanTranslated("&#99999999;")).toBe("");
  });
});

describe("automatische Übersetzung: Rezept", () => {
  function withGroups() {
    const x = r();
    x.ingredients[0]!.group = "For the dough";
    x.ingredients[1]!.group = "For the dough";
    x.steps[0]!.group = "For the dough";
    x.steps[1]!.group = "Finish";
    return x;
  }

  it("sammelt Abschnittsnamen einmal und hängt sie hinter die übrigen Texte", () => {
    const x = withGroups();
    expect(translatableGroups(x)).toEqual(["For the dough", "Finish"]);
    expect(autoTranslationTexts(x)).toEqual([...translatableTexts(x), "For the dough", "Finish"]);
    expect(translatableGroups(r())).toEqual([]);
  });

  it("baut die Teile samt übersetzter Abschnittsnamen", () => {
    const x = withGroups();
    const out = ["Pfannkuchen", "Luftig", "", "Mehl", "Ei", "gesiebt", "", "Verrühren.", "Braten.", "Für den Teig", "Finish"];
    const p = autoTranslationParts(x, out);
    expect(p.title).toBe("Pfannkuchen");
    expect(p.steps.map((s) => s.text)).toEqual(["Verrühren.", "Braten."]);
    // unveränderte Namen werden nicht doppelt gespeichert
    expect(p.groups).toEqual({ "For the dough": "Für den Teig" });
  });

  it("lässt groups weg, wenn es keine Abschnitte gibt, und prüft die Länge", () => {
    const x = r();
    const out = ["Pfannkuchen", "Luftig", "", "Mehl", "Ei", "gesiebt", "", "Verrühren.", "Braten."];
    expect("groups" in autoTranslationParts(x, out)).toBe(false);
    expect(() => autoTranslationParts(x, out.slice(1))).toThrow();
  });

  it("ändert den Fingerabdruck nicht: Abschnittsnamen zählen nicht zum Originaltext", () => {
    const a = r();
    const b = withGroups();
    expect(textFingerprint(a)).toBe(textFingerprint(b));
  });
});
