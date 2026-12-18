# Pinch – Rezeptverwaltung

Private Rezeptsammlung als Progressive Web App (PWA): React und TypeScript, die Daten liegen lokal auf dem Gerät (PouchDB auf IndexedDB), nach dem ersten Laden läuft alles offline. Oberfläche auf Deutsch, iPhone zuerst.

**Live:** https://toast-kuchen.github.io/Pinch/ (GitHub Pages, gebaut aus `main`)

> **Stand (Version 2.11.0):** Pinch läuft komplett ohne Server. Alle Daten liegen auf dem Gerät. Sicherung und Abgleich zwischen Telefonen laufen über eine Datei: Beim Einlesen zeigt die App vorab, was neu ist, was sich ändert und was sich widerspricht. Rezepte lassen sich aus Text, Foto und PDF übernehmen, oder als JSON (schema.org/Recipe), das eine KI aus einem Link, Foto oder PDF erzeugt (die App kopiert dafür die Anweisung auf Knopfdruck); die Texterkennung läuft im Gerät (siehe „Fahrplan“).

## Funktionen

- Neue Rezepte beginnen immer im Tab „Neu“ (Seite „Rezept hinzufügen“): von Hand schreiben, Foto, PDF, Text einfügen oder KI-Import; Rezepte bearbeiten, löschen; Favoriten; Schlagworte aus einem festen Set (13 Gerichtsarten wie Eis, Kuchen & Gebäck, Brot & Brötchen, Pizza & Pinsa, Auflauf, Eintopf & Suppe, Salat, Dip & Soße; dazu Schnell, Einfach, Über Nacht), die Pinch vorschlägt und die sich im Formular antippen und abwählen lassen
- Ein Bild zu jedem Rezept: Foto aufnehmen, aus den Fotos wählen oder „Bild vorschlagen“ (frei lizenzierte Fotos von Wikimedia Commons zur Auswahl, mit Urheber und Lizenz); ohne Foto erscheint ein farbiges Standardbild
- Suche nach Name, Zutat (auch mehrere), Schlagwort, Favoriten; Schnellfilter oben in der Liste: Schlagworte lassen sich mehrfach wählen (alle müssen passen), und die Leiste zeigt danach nur noch Schlagworte, die bei den übrigen Rezepten vorkommen
- Portionsumrechnung (das gespeicherte Original bleibt unverändert)
- Einkaufsliste (zusammenführen, abhaken), **nach Kategorien gegliedert** (seit 2.10.0: Obst & Gemüse, Vorräte / Konserven & Grundnahrungsmittel, Brot & Frühstück, Backen, Frisches Fleisch & Fisch, Aufschnitt, Käse & Milchprodukte, Haushalt, Säfte, Tiefkühlprodukte; die Zuordnung ist automatisch und je Eintrag korrigierbar)
- **Drucken** (seit 2.10.0): im Browser der Druckdialog, in der installierten App ein PDF des Rezepts über das Teilen-Menü des Telefons (dort „Drucken“)
- **Essensplan** (Tab „Woche“, seit 2.9.0): Woche von Montag bis Sonntag mit Frühstück, Mittag und Abend; Gerichte aus der Rezeptsammlung oder frei eingetragen (auch solche, die nicht in der Sammlung stehen), verschieben, kopieren, entfernen, Woche leeren, Wochen blättern, **Woche teilen** (seit 2.11.0: als Text über das Teilen-Menü oder als PDF). Der Plan gehört zum Telefon und steht in der Sicherungsdatei, wird aber nicht abgeglichen
- Rezept aus eingefügtem Text, **Foto** oder **PDF** übernehmen (auch von Webseiten per Copy and paste): Fotos lassen sich vorher drehen und zuschneiden, die Texterkennung läuft im Gerät (deutsch, auch offline), der erkannte Text wird vor dem Auswerten geprüft; danach Vorschau mit Duplikatwarnung
- Mehrsprachig: Original bleibt, Übersetzung verknüpft und umschaltbar. „Ins Deutsche übersetzen“ übersetzt auf Tippen automatisch (Dienst MyMemory, braucht einmal Netz; der Text des Rezepts geht dafür an translated.net, Mengen und Bilder nicht; Tageslimit des Dienstes, mit freiwilliger E-Mail-Adresse unter „Mehr“ höher); das Ergebnis ist als „maschinell – bitte prüfen“ gekennzeichnet und bleibt danach offline verfügbar. Alternativ eine Vorlage zum Selbstübersetzen
- Sicherung und Abgleich per Datei: Export mit Änderungsverlauf und Löschvermerken; beim Einlesen eine Vorschau (neu, aktualisieren, beide geändert = Konflikt zum Entscheiden, in der Datei gelöscht = nachfragen). Kategorien mit gleichem Namen werden zusammengeführt. Die Einkaufsliste wird nicht abgeglichen.
- Installierbar auf dem Home-Bildschirm, mit Update-Hinweis

## Entwicklung

Voraussetzung: Node.js 20 oder neuer.

```bash
npm install
npm run dev        # http://localhost:5173/Pinch/
npm run typecheck  # TypeScript strict
npm test           # Unit- und Datentests (Vitest)
npm run build      # Typprüfung und Produktions-Build nach dist/
npm run preview    # gebaute App unter http://localhost:4173/Pinch/
```

Die App läuft in einem Unterordner (`/Pinch/`). Wer die App lokal öffnet, muss deshalb auch lokal diesen Pfad verwenden.

## Veröffentlichen (GitHub Pages)

`.github/workflows/pages.yml` prüft jeden Pull Request (Typprüfung, Tests, Build) und veröffentlicht nach einem Merge in `main`. Einmalig nötig: im Repository **Settings → Pages → Build and deployment → Source: „GitHub Actions“** wählen.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `src/` | App: `pages/`, `components/`, `db/` (PouchDB, Operationen, Konflikte, Abgleich per Datei in `transfer.ts`), `lib/` (u. a. Bilder, Bildvorschläge, Texterkennung `ocr.ts`, PDF `pdf.ts`, Start-Diagnose), `main.tsx`, `styles.css` |
| `src/shared/` | reine Funktionen ohne Seiteneffekte (Datenmodell, Mengen und Einheiten, Skalierung, Suche, Einkaufsliste mit Kategorien, Essensplan, Duplikate, PDF-Schreiber, Text-Parser, schema.org, Konfliktvergleich, Versionsvergleich für den Abgleich, Bildaufbereitung und PDF-Text) mit eigenen Tests; Import als `@rezept/shared` |
| `public/` | Symbole und Favicon; `public/vendor/` (Texterkennung und pdf.js) wird von `scripts/vendor.mjs` aus den Paketen erzeugt und ist nicht eingecheckt |
| `scripts/` | `vendor.mjs` kopiert Tesseract.js (Kern, Worker, deutsche Sprachdaten) und pdf.js nach `public/vendor/` (läuft vor `dev` und `build`) |
| `test/` | Datentests der Datenbankschicht (laufen gegen PouchDB im Arbeitsspeicher, ohne Browser und Server) |
| `CLAUDE.md` | Arbeitsregeln für Claude Code |

## Teststand

Geprüft in einer Linux-Umgebung: Typprüfung, 651 Tests (560 Bibliothek, 12 Übersetzungsabruf, 11 Daten, 11 Essensplan, 8 Konflikte zwischen zwei Datenbanken, 17 Abgleich per Datei, 6 Start, 11 Bilder, 2 Knöpfe in Formularen, 13 Rezept-PDF und Text), Produktions-Build und Browsertests in Chrome unter `/Pinch/` (Rezept mit Bild speichern, Import aus Text mit Duplikatwarnung, Sicherung herunterladen, alle Daten löschen, Sicherung einlesen, Bild wieder da, Service Worker, Neuladen ohne Netz, keine Anfragen an `/api` oder `/db`; Bildvorschläge mit nachgebildetem Wikimedia, Standardbild, offline; Abgleich per Datei mit zwei getrennten Geräten: neu, aktualisieren, Konflikt entscheiden und zurückspielen, Löschung nur nach Haken, alte Sicherung, kaputte Datei; Foto- und PDF-Import mit Test-Foto (schräg, mit Rand), quer liegender Seite, zweitem Foto, PDF mit Text, Scan-PDF, PDF mit 23 Seiten, Scan-PDF mit 12 Seiten, gemischtem PDF aus Text- und Bildseiten, Blog-PDF mit Fotoseiten, Rezeptkarte, Hinweisen und Kommentaren, Handschrift-Foto (wird als nicht lesbar gemeldet), Blog-PDF ohne Textebene mit zwei Spalten und mehreren Teilrezepten (Sauerteig, Vorteig, Quellstück, Hauptteig), KI-Import (Anweisung kopieren, JSON als Codeblock mit Text davor und danach, Liste mit mehreren Rezepten und Duplikat, kaputtes JSON, Ersatzweg ohne Zwischenablage-Schnittstelle), kaputter PDF-Datei, Abbrechen, auch offline mit Service Worker, keine Fremdanfragen; Übersetzung mit nachgebautem Dienst: Maske, Tageslimit, Abbrechen, offline, Abschnittsnamen, E-Mail-Adresse; Essensplan: fünf Tabs, Woche mit Sonntag als letztem Tag, Gerichte aus der Sammlung und frei, Verschieben, Kopieren, Entfernen, gelöschtes Rezept, Sicherung auf ein zweites Gerät nur auf Wunsch; Einkaufsliste nach Kategorien mit Korrektur und Neuladen, Zutatenzeile, Trenner bei Abschnitten, Drucken als PDF mit nachgebautem Teilen-Menü, ohne Teilen-Menü als Download). Auf dem iPhone lief Version 1.0.0 als installierte App; im Safari-Tab hing der Start zunächst (dafür gibt es seit 2.0.1 eine Diagnose). **Nicht geprüft:** die echte Wikimedia-Schnittstelle, Bilder speichern und einlesen auf iOS, Foto- und PDF-Import auf dem iPhone (Speicherbedarf, Dauer, Kamerafotos, Safari), echte Rezeptfotos (nur erfundene Testseiten mit gedruckter Schrift), größere Sammlungen (Dauer und Speicher beim Erzeugen und Einlesen großer Dateien).

## Fahrplan

Pinch läuft künftig ganz ohne Server. Backup und Abgleich zwischen Telefonen laufen über eine Datei:

1. ~~Server-Teile entfernen~~ (erledigt in 2.0.0).
2. ~~Export und Import mit Änderungshistorie~~ (erledigt in 2.2.0).
3. ~~Foto- und PDF-Import direkt im Gerät (Texterkennung lokal)~~ (erledigt in 2.3.0).
4. Webseitenimport: heute per eingefügtem Text, den Parser mit echten Beispielen schärfen, danach weitere Wege.
