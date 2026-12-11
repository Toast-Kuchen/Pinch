import { describe, expect, it } from "vitest";
import type { Ingredient } from "./model.js";
import { scaleFactor, scaleIngredients } from "./scale.js";

const ings: Ingredient[] = Object.freeze([
  Object.freeze({ id: "a", amount: 500, unit: "g", name: "Mehl" }),
  Object.freeze({ id: "b", amount: 3, unit: null, name: "Eier" }),
  Object.freeze({ id: "c", amount: null, unit: null, name: "Salz" }),
  Object.freeze({ id: "d", amount: 1, amountMax: 2, unit: "el", name: "Öl" }),
  Object.freeze({ id: "e", amount: 250, unit: "g", name: "Zucker" }),
]) as unknown as Ingredient[];

describe("Portionsanpassung", () => {
  it("Faktor", () => {
    expect(scaleFactor(4, 8)).toBe(2);
    expect(scaleFactor(null, 8)).toBe(1);
    expect(scaleFactor(4, 0)).toBe(1);
  });
  it("verdoppelt Mengen, ändert Originaldaten nicht (eingefrorene Objekte)", () => {
    const before = JSON.stringify(ings);
    const s = scaleIngredients(ings, 4, 8);
    expect(JSON.stringify(ings)).toBe(before);
    expect(s[0]).toMatchObject({ amount: 1, unit: "kg", quantityText: "1 kg" });
    expect(s[1]?.quantityText).toBe("6");
    expect(s[2]?.quantityText).toBe("");
    expect(s[3]?.quantityText).toBe("2–4 EL");
    expect(s[0]?.source).toBe(ings[0]);
  });
  it("halbiert, Brüche und Einheitenwechsel", () => {
    const s = scaleIngredients(ings, 4, 2);
    expect(s[0]?.quantityText).toBe("250 g");
    expect(s[1]?.quantityText).toBe("1 ½");
  });
  it("Faktor 1 lässt alles unverändert", () => {
    const s = scaleIngredients(ings, 4, 4);
    expect(s.map((x) => x.amount)).toEqual([500, 3, null, 1, 250]);
  });
  it("ungerade Portionen (4 -> 6)", () => {
    const s = scaleIngredients(ings, 4, 6);
    expect(s[0]?.quantityText).toBe("750 g");
    expect(s[1]?.quantityText).toBe("4 ½");
  });
});
