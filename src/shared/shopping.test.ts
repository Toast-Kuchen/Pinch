import { describe, expect, it } from "vitest";
import type { ShopItemDoc } from "./model.js";
import { mergeDrafts, planAddToList, type ShopDraft } from "./shopping.js";

const ref = (id: string) => [{ id, title: id }];
const d = (name: string, amount: number | null, unit: string | null, r = "r1"): ShopDraft => ({ name, amount, unit, recipeRefs: ref(r) });
const item = (id: string, name: string, amount: number | null, unit: string | null, checked = false): ShopItemDoc => ({
  _id: id, type: "shop", name, amount, unit, checked, recipeRefs: ref("r0"), sortKey: 0, schemaVersion: 1, createdAt: "", updatedAt: "", updatedBy: "d",
});

describe("Einkaufsliste", () => {
  it("führt gleiche Zutaten zusammen und summiert", () => {
    const m = mergeDrafts([d("Mehl", 200, "g"), d("Mehl", 300, "g", "r2"), d("Eier", 2, null)]);
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({ name: "Mehl", amount: 500, unit: "g" });
    expect(m[0]?.recipeRefs.map((r) => r.id)).toEqual(["r1", "r2"]);
  });
  it("rechnet kompatible Einheiten um (g + kg)", () => {
    const m = mergeDrafts([d("Zucker", 500, "g"), d("Zucker", 1, "kg", "r2")]);
    expect(m[0]).toMatchObject({ amount: 1.5, unit: "kg" });
  });
  it("trennt inkompatible Einheiten nicht – Mengen derselben Familie ja, Stück vs. g nein", () => {
    const m = mergeDrafts([d("Butter", 100, "g"), d("Butter", 1, "pck")]);
    expect(m).toHaveLength(2);
  });
  it("Singular/Plural gleiche Zutat", () => {
    const m = mergeDrafts([d("Zwiebel", 1, null), d("Zwiebeln", 2, null)]);
    expect(m).toHaveLength(1);
    expect(m[0]?.amount).toBe(3);
  });
  it("Eintrag ohne Menge erhöht nichts, bleibt aber erhalten", () => {
    const m = mergeDrafts([d("Salz", null, null), d("Salz", 1, "prise")]);
    expect(m).toHaveLength(1);
    expect(m[0]?.amount).toBe(1);
  });
  it("Plan: erhöht vorhandene offene Einträge, legt neue an, ignoriert abgehakte", () => {
    const plan = planAddToList(
      [item("shop:1", "Mehl", 500, "g"), item("shop:2", "Milch", 1, "l", true)],
      [d("Mehl", 250, "g"), d("Milch", 1, "l"), d("Eier", 3, null)],
    );
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]).toMatchObject({ id: "shop:1", amount: 750, unit: "g" });
    expect(plan.creates.map((c) => c.name).sort()).toEqual(["Eier", "Milch"]);
  });
});
