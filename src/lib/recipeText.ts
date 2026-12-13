import { formatQuantity, scaleIngredients, translationOutdated, unitLabel, type RecipeDoc, type TranslationDoc } from "@rezept/shared";

/** Rezept als Klartext (Teilen/Kopieren), mit den angezeigten (ggf. skalierten/übersetzten) Werten. */
export function recipeAsText(r: RecipeDoc, servings: number | null, tr: TranslationDoc | null): string {
  const lines: string[] = [];
  lines.push(tr?.title || r.title);
  const desc = tr ? tr.description : r.description;
  if (desc) lines.push("", desc);
  if (servings) lines.push("", `Portionen: ${servings}`);
  lines.push("", "Zutaten:");
  const scaled = scaleIngredients(r.ingredients, r.servings, servings ?? r.servings);
  let group: string | undefined;
  for (const s of scaled) {
    if (s.source.group !== group) {
      // Ein Eintrag ohne Abschnitt nach einem Abschnitt bekommt eine Leerzeile, damit er nicht zum vorigen gehört
      if (!s.source.group) lines.push("");
      group = s.source.group;
      if (group) lines.push(`${tr?.groups?.[group] || group}:`);
    }
    const t = tr?.ingredients.find((i) => i.id === s.source.id);
    const name = t?.name || s.source.name;
    const note = t ? t.note : s.source.note;
    lines.push(`- ${[s.quantityText, name].filter(Boolean).join(" ")}${note ? `, ${note}` : ""}`);
  }
  lines.push("", "Zubereitung:");
  let stepGroup: string | undefined;
  r.steps.forEach((st, i) => {
    if (st.group !== stepGroup) {
      if (!st.group) lines.push("");
      stepGroup = st.group;
      if (stepGroup) lines.push(`${tr?.groups?.[stepGroup] || stepGroup}:`);
    }
    lines.push(`${i + 1}. ${tr?.steps.find((x) => x.id === st.id)?.text || st.text}`);
  });
  const notes = tr ? tr.notes : r.notes;
  if (notes) lines.push("", `Notizen: ${notes}`);
  if (r.source.url) lines.push("", `Quelle: ${r.source.url}`);
  return lines.join("\n");
}

export { formatQuantity, translationOutdated, unitLabel };
