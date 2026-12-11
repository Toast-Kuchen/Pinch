/**
 * Einkaufsliste: Zusammenführen von Zutaten (reine Funktionen, offline nutzbar).
 */
import type { Ingredient, ShopItemDoc } from "./model.js";
import { ingredientKey } from "./text.js";
import { convertAmount, prettifyQuantity, unitFamily } from "./units.js";

export interface ShopDraft {
  name: string;
  amount: number | null;
  unit: string | null;
  note?: string;
  recipeRefs: { id: string; title: string }[];
}

/** Erzeugt Einkaufslisten-Entwürfe aus (skalierten) Zutaten. */
export function draftsFromIngredients(
  ingredients: readonly { source: Ingredient; amount: number | null; unit: string | null }[],
  recipe: { id: string; title: string },
): ShopDraft[] {
  return ingredients.map((x) => ({
    name: x.source.name,
    amount: x.amount,
    unit: x.unit,
    note: x.source.note,
    recipeRefs: [recipe],
  }));
}

type Mergeable = { name: string; amount: number | null; unit: string | null };

function compatible(a: Mergeable, b: Mergeable): boolean {
  if (ingredientKey(a.name) !== ingredientKey(b.name)) return false;
  if (a.amount === null || b.amount === null) return true;
  return unitFamily(a.unit) === unitFamily(b.unit);
}

function mergeRefs(a: { id: string; title: string }[], b: { id: string; title: string }[]) {
  const out = [...a];
  for (const r of b) if (!out.some((x) => x.id === r.id)) out.push(r);
  return out;
}

/** Summiert zwei Mengen derselben Familie. Gibt die Anzeige-Einheit des ersten Eintrags zurück, wenn sinnvoll. */
function sumAmounts(a: Mergeable, b: Mergeable): { amount: number | null; unit: string | null } {
  if (a.amount === null) return { amount: b.amount, unit: b.amount === null ? a.unit : b.unit };
  if (b.amount === null) return { amount: a.amount, unit: a.unit };
  const conv = convertAmount(b.amount, b.unit, a.unit);
  const total = a.amount + (conv ?? b.amount);
  const p = prettifyQuantity(total, a.unit);
  return { amount: Math.round(p.amount * 1000) / 1000, unit: p.unit };
}

/** Fasst doppelte Einträge innerhalb einer Entwurfsliste zusammen. */
export function mergeDrafts(drafts: readonly ShopDraft[]): ShopDraft[] {
  const out: ShopDraft[] = [];
  for (const d of drafts) {
    const target = out.find((o) => compatible(o, d));
    if (!target) {
      out.push({ ...d, recipeRefs: [...d.recipeRefs] });
      continue;
    }
    const s = sumAmounts(target, d);
    target.amount = s.amount;
    target.unit = s.unit;
    target.recipeRefs = mergeRefs(target.recipeRefs, d.recipeRefs);
    if (d.note && !target.note?.includes(d.note)) target.note = [target.note, d.note].filter(Boolean).join("; ");
  }
  return out;
}

export interface AddPlan {
  /** Bestehende (nicht abgehakte) Einträge, die erhöht werden */
  updates: { id: string; amount: number | null; unit: string | null; recipeRefs: { id: string; title: string }[]; note?: string }[];
  /** Neue Einträge */
  creates: ShopDraft[];
}

/** Plant das Hinzufügen zur bestehenden Liste (abgehakte Einträge werden nicht erweitert). */
export function planAddToList(existing: readonly ShopItemDoc[], drafts: readonly ShopDraft[]): AddPlan {
  const merged = mergeDrafts(drafts);
  const open = existing.filter((e) => !e.checked && !e._deleted);
  const updates = new Map<string, AddPlan["updates"][number]>();
  const creates: ShopDraft[] = [];
  for (const d of merged) {
    const target = open.find((e) => compatible(e, d));
    if (!target) {
      creates.push(d);
      continue;
    }
    const base = updates.get(target._id);
    const cur: Mergeable = { name: target.name, amount: base ? base.amount : target.amount, unit: base ? base.unit : target.unit };
    const s = sumAmounts(cur, d);
    updates.set(target._id, {
      id: target._id,
      amount: s.amount,
      unit: s.unit,
      recipeRefs: mergeRefs(base?.recipeRefs ?? target.recipeRefs, d.recipeRefs),
      note: d.note && !(base?.note ?? target.note)?.includes(d.note) ? [base?.note ?? target.note, d.note].filter(Boolean).join("; ") : (base?.note ?? target.note),
    });
  }
  return { updates: [...updates.values()], creates };
}
