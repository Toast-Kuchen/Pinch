import type { Ingredient } from "./model.js";
import { formatQuantity } from "./quantity.js";
import { prettifyQuantity } from "./units.js";

export interface ScaledIngredient {
  /** Referenz auf die Original-Zutat (unverändert) */
  source: Ingredient;
  amount: number | null;
  amountMax: number | null;
  unit: string | null;
  /** Anzeigetext der Menge, z. B. "1 ½ kg" */
  quantityText: string;
}

/** Skalierungsfaktor; ohne gültige Basis-/Zielportionen 1. */
export function scaleFactor(base: number | null | undefined, target: number | null | undefined): number {
  if (!base || !target || base <= 0 || target <= 0 || !Number.isFinite(base) || !Number.isFinite(target)) return 1;
  return target / base;
}

/**
 * Skaliert Zutaten OHNE die Originaldaten zu verändern (reine Funktion).
 * Gruppen- und Namensinformationen bleiben über `source` erreichbar.
 */
export function scaleIngredients(
  ingredients: readonly Ingredient[],
  base: number | null | undefined,
  target: number | null | undefined,
  locale: "de" | "en" = "de",
): ScaledIngredient[] {
  const f = scaleFactor(base, target);
  return ingredients.map((ing) => {
    let amount = ing.amount === null ? null : ing.amount * f;
    let amountMax = ing.amountMax == null ? null : ing.amountMax * f;
    let unit = ing.unit;
    if (amount !== null && f !== 1) {
      const p = prettifyQuantity(amount, unit);
      if (p.unit !== unit && amountMax !== null) {
        const ratio = p.amount / amount;
        amountMax = amountMax * ratio;
      }
      amount = p.amount;
      unit = p.unit;
    }
    return {
      source: ing,
      amount,
      amountMax,
      unit,
      quantityText: formatQuantity({ amount, amountMax, unit }, locale),
    };
  });
}
