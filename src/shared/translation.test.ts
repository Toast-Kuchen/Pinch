import { describe, expect, it } from "vitest";
import { emptyRecipe } from "./model.js";
import { textFingerprint, translatableTexts, translationOutdated, translationParts } from "./translation.js";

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
