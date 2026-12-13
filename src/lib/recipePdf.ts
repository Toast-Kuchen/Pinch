import { buildPdf, scaleIngredients, type PdfBlock, type RecipeDoc, type TranslationDoc } from "@rezept/shared";
import { fmtMinutes } from "./format.js";

/** Rezept als druckbare Blöcke, mit den angezeigten (ggf. umgerechneten und übersetzten) Werten wie in der Rezeptansicht. */
export function recipePdfBlocks(r: RecipeDoc, servings: number | null, tr: TranslationDoc | null): PdfBlock[] {
  const blocks: PdfBlock[] = [{ kind: "title", text: tr?.title || r.title }];

  const meta: string[] = [];
  const target = servings ?? r.servings;
  if (target) meta.push(`Portionen: ${target}`);
  const times: [string, number | null | undefined][] = [
    ["Vorbereitung", r.times.prepMinutes],
    ["Kochen/Backen", r.times.cookMinutes],
    ["Ruhen", r.times.restMinutes],
  ];
  for (const [label, m] of times) if (m) meta.push(`${label}: ${fmtMinutes(m)}`);
  if (meta.length) blocks.push({ kind: "meta", text: meta.join("   ·   ") });

  const desc = tr ? tr.description : r.description;
  if (desc) blocks.push({ kind: "space", pt: 6 }, { kind: "paragraph", text: desc });

  if (r.ingredients.length > 0) {
    blocks.push({ kind: "heading", text: "Zutaten", level: 1 });
    let group: string | undefined;
    for (const s of scaleIngredients(r.ingredients, r.servings, target ?? r.servings)) {
      if (s.source.group !== group) {
        // Eintrag ohne Abschnitt nach einem Abschnitt: Abstand, damit er nicht zum vorigen gehört
        if (!s.source.group) blocks.push({ kind: "rule" });
        group = s.source.group;
        if (group) blocks.push({ kind: "heading", text: tr?.groups?.[group] || group, level: 2 });
      }
      const t = tr?.ingredients.find((i) => i.id === s.source.id);
      const name = t?.name || s.source.name;
      const note = t ? t.note : s.source.note;
      blocks.push({ kind: "item", label: s.quantityText, text: `${name}${note ? `, ${note}` : ""}` });
    }
  }

  if (r.steps.length > 0) {
    blocks.push({ kind: "heading", text: "Zubereitung", level: 1 });
    let group: string | undefined;
    r.steps.forEach((st, i) => {
      if (st.group !== group) {
        if (!st.group) blocks.push({ kind: "rule" });
        group = st.group;
        if (group) blocks.push({ kind: "heading", text: tr?.groups?.[group] || group, level: 2 });
      }
      blocks.push({ kind: "step", no: i + 1, text: tr?.steps.find((x) => x.id === st.id)?.text || st.text });
    });
  }

  const notes = tr ? tr.notes : r.notes;
  if (notes) blocks.push({ kind: "heading", text: "Notizen", level: 1 }, { kind: "paragraph", text: notes });

  const src = r.source;
  const from = src.url ? [src.title || src.url, src.author ? `(${src.author})` : ""].filter(Boolean).join(" ") : "";
  if (from) blocks.push({ kind: "space", pt: 14 }, { kind: "small", text: `Quelle: ${from}` });
  return blocks;
}

/** Das PDF eines Rezepts (Bytes). */
export function recipePdf(r: RecipeDoc, servings: number | null, tr: TranslationDoc | null): Uint8Array {
  return buildPdf(recipePdfBlocks(r, servings, tr), { title: tr?.title || r.title, footer: "Pinch" });
}

/** Dateiname: nur Buchstaben, Ziffern, Leerzeichen und . _ - (das Teilen-Menü ändert sonst Zeichen). */
export function pdfFileName(title: string): string {
  const clean = title.replace(/[^\p{L}\p{N} ._-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return `${clean || "Rezept"}.pdf`;
}
