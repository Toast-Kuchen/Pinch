import type { RecipeDoc, TranslationDoc } from "@rezept/shared";
import { isStandalone } from "./format.js";
import { pdfFileName, recipePdf } from "./recipePdf.js";

export type PrintResult = "shared" | "printed" | "downloaded" | "cancelled";

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * PDF des Rezepts über das Teilen-Menü des Telefons (dort: „Drucken“, „In Dateien sichern“, Mail …).
 * Wo das nicht geht (Rechner ohne Teilen-Menü für Dateien), wird die Datei heruntergeladen.
 * Muss direkt aus einem Tipp aufgerufen werden: das Teilen-Menü verlangt eine frische Benutzeraktion,
 * deshalb wird das PDF ohne Wartezeit (rein rechnerisch, ohne Netz) erzeugt.
 */
export async function sharePdf(recipe: RecipeDoc, servings: number | null, tr: TranslationDoc | null): Promise<PrintResult> {
  const file = new File([recipePdf(recipe, servings, tr) as BlobPart], pdfFileName(tr?.title || recipe.title), { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: tr?.title || recipe.title });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
      throw e;
    }
  }
  download(file);
  return "downloaded";
}

/**
 * „Drucken“: In einem normalen Browserfenster der Druckdialog des Browsers. In der auf dem Startbildschirm
 * installierten App tut `window.print()` (besonders auf dem iPhone) nichts, deshalb dort das PDF über das Teilen-Menü.
 */
export async function printRecipe(recipe: RecipeDoc, servings: number | null, tr: TranslationDoc | null): Promise<PrintResult> {
  if (isStandalone()) return sharePdf(recipe, servings, tr);
  window.print();
  return "printed";
}
