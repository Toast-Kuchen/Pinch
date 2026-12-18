import { planPdf, planPdfFileName, planPdfTitle, type PlanEntryDoc, type RecipeDoc, type TranslationDoc } from "@rezept/shared";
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
 * PDF über das Teilen-Menü des Telefons (dort: „Drucken“, „In Dateien sichern“, Mail …).
 * Wo das nicht geht (Rechner ohne Teilen-Menü für Dateien), wird die Datei heruntergeladen.
 * Muss direkt aus einem Tipp aufgerufen werden: das Teilen-Menü verlangt eine frische Benutzeraktion,
 * deshalb wird das PDF vorher ohne Wartezeit (rein rechnerisch, ohne Netz) erzeugt.
 */
export async function sharePdfBytes(bytes: Uint8Array, fileName: string, title: string): Promise<PrintResult> {
  const file = new File([bytes as BlobPart], fileName, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
      throw e;
    }
  }
  download(file);
  return "downloaded";
}

/** PDF des Rezepts über das Teilen-Menü (siehe `sharePdfBytes`) */
export async function sharePdf(recipe: RecipeDoc, servings: number | null, tr: TranslationDoc | null): Promise<PrintResult> {
  const title = tr?.title || recipe.title;
  return sharePdfBytes(recipePdf(recipe, servings, tr), pdfFileName(title), title);
}

/** PDF des Essensplans einer Woche über das Teilen-Menü (siehe `sharePdfBytes`) */
export async function sharePlanPdf(entries: readonly PlanEntryDoc[], anyDay: string, recipeTitle: (id: string) => string | undefined): Promise<PrintResult> {
  return sharePdfBytes(planPdf(entries, anyDay, recipeTitle), planPdfFileName(anyDay), planPdfTitle(anyDay));
}

/**
 * Text über das Teilen-Menü, sonst in die Zwischenablage. „cancelled“, wenn der Nutzer das Teilen-Menü schließt
 * (keine Fehlermeldung); alles andere Fehlgeschlagene wird als Fehler geworfen.
 */
export async function shareText(title: string, text: string): Promise<"shared" | "copied" | "cancelled"> {
  try {
    if (navigator.share) {
      await navigator.share({ title, text });
      return "shared";
    }
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch (e) {
    if ((e as Error).name === "AbortError") return "cancelled";
    throw e;
  }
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
