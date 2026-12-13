/** Schreibende Aktionen der Oberfläche: binden Datenbank + Gerät und aktualisieren danach sofort die Ansicht. */
import type { CategoryDoc, ImageDoc, ImageSource, PlanDraft, PlanEntryDoc, PlanSlot, RecipeDoc, ShopDraft, ShopItemDoc, TranslationDoc } from "@rezept/shared";
import { autoResolveIdentical, loadConflict, resolveConflict, type ConflictDetail } from "./conflicts.js";
import * as ops from "./ops.js";
import { getDeviceInfo, getLocal, getState, refresh } from "./store.js";
import type { Choice } from "@rezept/shared";

async function done<T>(p: Promise<T>): Promise<T> {
  const r = await p;
  await refresh();
  return r;
}

const db = () => getLocal();
const dev = () => getDeviceInfo();

export const actions = {
  saveRecipe: (r: RecipeDoc) => done(ops.saveRecipe(db(), r, dev())),
  deleteRecipe: (r: RecipeDoc) => done(ops.deleteRecipe(db(), r)),
  toggleFavorite: (id: string) => done(ops.toggleFavorite(db(), id, dev())),
  addCategory: (name: string) => done(ops.addCategory(db(), name, dev(), getState().categories)),
  renameCategory: (id: string, name: string) => done(ops.renameCategory(db(), id, name, dev())),
  deleteCategory: (id: string) => done(ops.deleteCategory(db(), id, getState().recipes, dev())),
  addImage: (recipeId: string | null, img: ops.PreparedImage, source: ImageSource): Promise<ImageDoc> => done(ops.addImage(db(), recipeId, img, source, dev())),
  removeImage: (id: string) => done(ops.removeImage(db(), id)),
  saveTranslation: (t: TranslationDoc) => done(ops.saveTranslation(db(), t, dev())),
  newTranslation: (r: RecipeDoc, lang: string, parts: Partial<TranslationDoc> = {}) => ops.newTranslation(r, lang, dev(), parts),
  deleteTranslation: async (t: TranslationDoc) => {
    const cur = await db().get(t._id);
    await db().remove(cur._id, cur._rev);
    await refresh();
  },
  addToShopping: (drafts: ShopDraft[]) => done(ops.addToShopping(db(), drafts, getState().shop, dev())),
  addManualShopItem: (name: string, amount: number | null, unit: string | null) =>
    done(ops.addManualShopItem(db(), name, amount, unit, getState().shop, dev())),
  toggleShopItem: (id: string) => done(ops.toggleShopItem(db(), id, dev())),
  editShopItem: (id: string, patch: Partial<Pick<ShopItemDoc, "name" | "amount" | "unit" | "note">>) => done(ops.editShopItem(db(), id, patch, dev())),
  removeShopItems: (items: ShopItemDoc[]) => done(ops.removeShopItems(db(), items)),
  mergeShoppingDuplicates: () => done(ops.mergeShoppingDuplicates(db(), getState().shop, dev())),
  addPlanEntry: (draft: PlanDraft) => done(ops.addPlanEntry(db(), draft, getState().plan, dev())),
  editPlanEntry: (id: string, patch: { title?: string; note?: string }) => done(ops.editPlanEntry(db(), id, patch, dev())),
  movePlanEntry: (id: string, date: string, slot: PlanSlot) => done(ops.movePlanEntry(db(), id, date, slot, getState().plan, dev())),
  copyPlanEntry: (entry: PlanEntryDoc, date: string, slot: PlanSlot) => done(ops.copyPlanEntry(db(), entry, date, slot, getState().plan, dev())),
  removePlanEntries: (items: PlanEntryDoc[]) => done(ops.removePlanEntries(db(), items)),
  clearPlanRange: (from: string, to: string) => done(ops.clearPlanRange(db(), from, to, getState().plan)),
  loadConflict: (id: string) => loadConflict(db(), id),
  resolveConflict: (d: ConflictDetail, choices: Record<string, Choice>) => done(resolveConflict(db(), d, choices, dev())),
  autoResolve: () => done(autoResolveIdentical(db())),
};
