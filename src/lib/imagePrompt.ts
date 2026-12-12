/**
 * Merker „nach dem Speichern ein Bild anbieten“. Das neue Rezept bekommt auf seiner Ansicht einmal die
 * Bildauswahl angezeigt (wie die Titelbild-Auswahl nach dem Anlegen einer Reise in TripBase).
 */
const KEY = "pinch-bild-anbieten";

export function offerImageFor(recipeId: string): void {
  try {
    sessionStorage.setItem(KEY, recipeId);
  } catch {
    /* ohne Sitzungsspeicher gibt es nur den Hinweis auf der Rezeptseite */
  }
}

/** Gibt true zurück, wenn für dieses Rezept ein Angebot vorgemerkt war, und löscht den Merker. */
export function takeImageOffer(recipeId: string): boolean {
  try {
    if (sessionStorage.getItem(KEY) !== recipeId) return false;
    sessionStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
