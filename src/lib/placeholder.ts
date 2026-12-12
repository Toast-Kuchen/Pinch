/** Standardbild für Rezepte ohne Foto: Farbton und Buchstabe ergeben sich stabil aus dem Rezeptnamen. */

export function placeholderHue(seed: string): number {
  let h = 2166136261;
  for (const ch of seed) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  // Warme Farben bevorzugen (Rot bis Grün), damit es nach Küche aussieht
  return Math.abs(h) % 150;
}

export function placeholderLetter(title: string): string {
  const m = title.trim().match(/\p{L}|\p{N}/u);
  return m ? m[0].toLocaleUpperCase("de-DE") : "•";
}
