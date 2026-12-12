/**
 * Anweisung, die man einer KI (mit Webzugriff, Foto- oder PDF-Lesen) zusammen mit Link, Foto oder PDF gibt.
 * Die App kopiert sie auf Knopfdruck in die Zwischenablage; die Antwort der KI wird im Feld „Rezepttext“ eingefügt
 * und von `parseRecipeJson` gelesen. Das Beispiel am Ende wird im Test durch dieselbe Auswertung geschickt.
 */
export const AI_IMPORT_PROMPT = `Aufgabe: Lies das Rezept aus dem Link, Foto, PDF oder Text, den ich dir gebe, und gib es als JSON im Format schema.org/Recipe zurück. Antworte nur mit dem JSON in einem Codeblock, ohne Erklärungen davor oder danach.

Regeln:
- Ein Rezept ist ein Objekt. Mehrere Rezepte gibst du als Liste (Array) mit mehreren Objekten zurück.
- Gib den Inhalt vollständig und wortgetreu wieder. Erfinde nichts, ergänze nichts, ändere keine Mengen, Einheiten, Temperaturen oder Zeiten. Was nicht lesbar ist oder fehlt, lässt du weg und vermerkst es in "description" mit "Unklar: …".
- Behalte die Sprache des Rezepts bei (nicht übersetzen) und setze "inLanguage", z. B. "de".
- Felder: "@context" ("https://schema.org"), "@type" ("Recipe"), "name", "description" (Kurzbeschreibung, Tipps, Hinweise, Zubehör), "recipeYield" (Portionen oder Stückzahl, z. B. "4 Portionen"), "prepTime", "cookTime", "totalTime" (ISO 8601, z. B. "PT20M" oder "PT1H30M"), "recipeCategory" (Liste), "recipeIngredient", "recipeInstructions", "inLanguage", "url" (Link zur Quelle, falls vorhanden), "author" (Name, falls vorhanden).
- "recipeIngredient": eine Zutat pro Eintrag als Text, Menge zuerst: "250 g Mehl", "2 EL Olivenöl", "1 Prise Salz", "3 Eier - Größe M" (Hinweise hinter einem Gedankenstrich). Zahlen und Einheiten genau wie im Original.
- Zutatengruppen (z. B. "Für den Teig") als eigener Eintrag mit Doppelpunkt am Ende ("Für den Teig:"), danach die Zutaten dieser Gruppe.
- "recipeInstructions": Liste von Schritten {"@type": "HowToStep", "text": "…"}, ein Schritt pro Handlung, in der Reihenfolge des Originals, ohne Nummerierung im Text. Besteht das Rezept aus mehreren Teilen (z. B. Vorteig und Hauptteig), nimm {"@type": "HowToSection", "name": "…", "itemListElement": [Schritte]}.
- Keine Bilder-Links, keine Nährwerte, keine Bewertungen, keine Kommentare, keine Werbung.

Beispiel für die Form:
\`\`\`json
{
  "@context": "https://schema.org",
  "@type": "Recipe",
  "name": "Beispielkuchen",
  "description": "Saftiger Rührkuchen. Tipp: Eier vorher aus dem Kühlschrank nehmen.",
  "inLanguage": "de",
  "recipeYield": "12 Stücke",
  "prepTime": "PT20M",
  "cookTime": "PT50M",
  "totalTime": "PT1H10M",
  "recipeCategory": ["Kuchen"],
  "recipeIngredient": [
    "Für den Teig:",
    "250 g Mehl",
    "200 g Zucker",
    "4 Eier - Größe M",
    "Für den Guss:",
    "100 g Puderzucker",
    "2 EL Zitronensaft"
  ],
  "recipeInstructions": [
    {
      "@type": "HowToSection",
      "name": "Teig",
      "itemListElement": [
        { "@type": "HowToStep", "text": "Den Ofen auf 180 °C vorheizen." },
        { "@type": "HowToStep", "text": "Alle Zutaten für den Teig verrühren und in die Form geben." }
      ]
    },
    {
      "@type": "HowToSection",
      "name": "Guss",
      "itemListElement": [
        { "@type": "HowToStep", "text": "Puderzucker mit Zitronensaft glatt rühren und auf den kalten Kuchen streichen." }
      ]
    }
  ],
  "url": "https://beispiel.example/kuchen",
  "author": "Beispielautorin"
}
\`\`\`
`;
