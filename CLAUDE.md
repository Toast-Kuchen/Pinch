# CLAUDE.md – Pinch (Rezeptverwaltung)

Private Rezeptsammlung als installierbare Web-App (PWA), offline-first, iPhone zuerst, deutsche Oberfläche.
Live: https://toast-kuchen.github.io/Pinch/ (GitHub Pages aus `main`, per GitHub Actions gebaut; öffentliches Repo – keine Geheimnisse committen).
Version 2.3.3 (`APP_VERSION` in `src/shared/index.ts`, `version` in `package.json`).

## Ziel und Stand

- Pinch läuft **ohne Server**: kein Raspberry-Pi-Dienst, kein CouchDB, kein Docker, keine Anmeldung. Alle Daten liegen auf dem Gerät. Backup und Abgleich zwischen Telefonen laufen über eine Datei (Export/Import).
- Das Repo wurde aus dem Programmpaket vom 25.11.2026 übernommen (früher Monorepo mit Backend). Seit 2.0.0 sind alle Server-Teile aus dem Frontend entfernt (Sync, Anmeldung, Server-API, Server-Import, Bildsuche, automatische Übersetzung). Es gibt keine Anfragen an `/api` oder `/db` mehr; nicht wieder einbauen.
- **Bilder:** Jedes Rezept zeigt ein Bild: eigenes Foto, ein Vorschlag von Wikimedia Commons oder das Standardbild (`RecipeCover` in `src/components/ui.tsx`, Farbe und Buchstabe aus dem Rezeptnamen). Ein neues Rezept ohne Bild bekommt nach dem Speichern einmal die Auswahl angeboten (`src/lib/imagePrompt.ts`). Gespeichert wird weiter ohne Bildzwang.
- **Import (seit 2.3.0):** Text einfügen (auch für Webseiten per Copy and paste), **Foto** (vorher drehen und zuschneiden) und **PDF** einlesen. Der erkannte Text landet im Textfeld der Import-Seite (mehrere Seiten werden angehängt), der Nutzer prüft ihn und startet „Text auswerten“; danach der bekannte Weg (`parseRecipeText` → Vorschau → Duplikatwarnung). Übersetzung nur von Hand (Vorlage aus dem Original).
- **Foto und PDF im Gerät (seit 2.3.0):** Texterkennung mit Tesseract.js (deutsch, nur LSTM) in `src/lib/ocr.ts` (Bild drehen, zuschneiden, geradestellen, Kontrast; Ausrichtung prüfen; Worker nach jedem Lauf beenden), PDF mit pdf.js in `src/lib/pdf.ts` (**immer alle Seiten, kein Seitenlimit**; je Seite Textebene direkt, hat eine Seite keine, wird sie gezeichnet und per Texterkennung gelesen, auch gemischte PDFs; ein Worker für alle Seiten, alle 8 Seiten neu gestartet; Fortschritt je Seite, Abbrechen, fehlgeschlagene Seiten werden gemeldet statt still übergangen; nie wieder eine Seitengrenze einbauen, das PDF des Nutzers hat 23 Seiten). Reine Bildfunktionen in `src/shared/imgprep.ts`, Zeilenaufbau und Textbereinigung in `src/shared/pdftext.ts` (mit Tests; `cleanScanText` entfernt auch Symbolzeichen aus Icon-Schriften, die PDFs von Webseiten in der Textebene mitbringen). Oberfläche: `CropSheet` (Rahmen ziehen, Drehen, Automatisch) und `BusyDialog` (Fortschritt, Abbrechen). Alles läuft lokal, nichts wird hochgeladen. Die Dateien (Kern, Worker, deutsche Sprachdaten, pdf.js) stammen aus den fest eingetragenen Paketen und werden von `scripts/vendor.mjs` nach `public/vendor/` kopiert (läuft vor `dev` und `build`, steht in `.gitignore`); der Service Worker legt sie mit in den Precache (ca. 9,5 MB). Adressen immer über `vendorUrl()` (nutzt `BASE_URL`). Grenzen: nur deutsche Sprachdaten, Spaltenlayouts in PDFs werden zeilenweise gelesen. **Handschrift wird nicht erkannt** (gemessen: Sicherheit 25 %, Druckschrift 92–95 %, Fotos ohne Schrift 25–32): `ocrUsable()` / `MIN_OCR_CONF` in `src/shared/pdftext.ts` trennt brauchbaren Text von Zeichensalat; bei einem Foto wird dann nichts ins Textfeld geschrieben und eine klare Meldung gezeigt, bei einem PDF werden solche Seiten (Fotos ohne Text) übersprungen und mit Nummer gemeldet. Nie Zeichensalat in den Text übernehmen: Er täuscht Zutatenzeilen vor und verfälscht die Auswertung.
- **Auswertung von Webseiten-Text (seit 2.3.2):** `parseRecipeText` (`src/shared/recipeText.ts`) erkennt in langem Webseiten-Text (PDF-Druck oder Copy and paste) die **Rezeptkarte** (`findRecipeCard`): Sie beginnt bei der ersten Zutatenüberschrift, auf die mindestens zwei Zutatenzeilen mit Menge folgen (eine Überschrift „Zutaten für …“ über Fließtext in der Einleitung zählt nicht), endet bei Nährwerten/Kommentaren/Fußzeile (`END_HEAD`); der Titel kommt aus der Brotkrumenzeile („Startseite / Rezepte / … / Titel“) oder steht über der Bewertungszeile. Kopfzeile mit Werten darunter („ZUBEREITUNG  ZEIT GESAMT  PORTIONEN“ / „15 Minuten  15 Minuten  6 Portionen“) liefert Zeiten und Portionen; nummerierte „HINWEIS“-Blöcke und Zubehörzeilen („DU BENÖTIGST …“) werden Notizen in der Beschreibung; „Menge Zutat - Hinweis“ trennt am Gedankenstrich (`quantity.ts`). Schlichter Rezepttext ohne Ballast läuft wie vorher (erste Zeile = Titel). Der Test nutzt einen **erfundenen** Blogtext (Originaltexte Dritter nicht ins Repo).
- **Abgleich per Datei (seit 2.2.0):** Die Datei (`EXPORT_VERSION` 2, `src/db/transfer.ts`) enthält pro Dokument alle aktuellen Versionen mit Revisionskette, Löschvermerke und Bilder als Base64. Beim Einlesen vergleicht `analyzeFile` die Ketten (`src/shared/syncplan.ts`, reine Funktion `classify`) und zeigt eine Vorschau (`src/pages/FileSync.tsx`, Route `#/abgleich`); geschrieben wird erst nach Bestätigung, mit `new_edits:false` (gleiche Revisionen wie auf dem anderen Gerät). Regeln: Fortsetzung = aktualisieren; unabhängig geändert = Konflikt (beide Fassungen bleiben, Entscheidung in der Konfliktansicht); gleicher Inhalt mit anderem Verlauf wird still zusammengeführt; **Löschungen werden nur nach Haken übernommen** (Vorauswahl aus); hier gelöscht und dort weiter bearbeitet = Wiederherstellen anbieten; Kategorien gleichen Namens: die kleinere ID gilt auf beiden Geräten; Einkaufsliste nur auf ausdrücklichen Wunsch (ergänzen, nie abgleichen); entfernte Übersetzungen und Bilder werden nicht abgeglichen. Alte Dateien (Version 1, ohne Verlauf) werden nur ergänzt. Wer die Dateiformat ändert, erhöht `EXPORT_VERSION` und liest ältere Fassungen weiter.
- Anforderungen (unverändert): Rezepte, Kategorien, Favoriten, Bilder (jedes Rezept hat mindestens eins), Suche nach Name, Zutaten, Kategorie, Portionsumrechnung ohne das Original zu ändern, Einkaufsliste (pro Telefon, wird nicht abgeglichen), Import aus Text, Foto, PDF und Webseite mit bearbeitbarer Vorschau und Duplikatwarnung, Mehrsprachigkeit (Original bleibt, Übersetzung verknüpft), nichts geht still verloren (Löschvermerke, sichtbare Konflikte).

## Fahrplan

1. ~~Server-Teile entfernen~~ (erledigt in 2.0.0).
2. ~~Abgleich per Datei~~ (erledigt in 2.2.0).
3. ~~Foto- und PDF-Import im Gerät~~ (erledigt in 2.3.0).
4. **Webseitenimport:** zunächst Text einfügen (Parser `src/shared/recipeText.ts`, schema.org-Auswertung in `src/shared/schemaorg.ts`). Ein Browser darf fremde Seiten nicht selbst abrufen, weitere Wege (iOS-Kurzbefehl, Abruf-Dienst) sind offen.

## Branches

- `main` ist der Standard-Branch. GitHub Pages veröffentlicht `main`.
- Neue Arbeit immer auf einem eigenen Branch von `main` (z. B. `claude/<thema>`), Änderungen per Pull Request. Nie direkt auf `main` committen oder pushen. Der Nutzer mergt selbst.
- Erledigte Branches löscht der Nutzer auf GitHub (der Proxy der Cloud-Umgebung erlaubt kein Löschen über die API).

## Technik

- React 18, TypeScript (strict), Vite, `vite-plugin-pwa` (Workbox, Update per Hinweis: `registerType: "prompt"`), PouchDB (`pouchdb-browser`) auf IndexedDB, Hash-Routing (`#/…`).
- `src/shared/` enthält reine Funktionen ohne Seiteneffekte und wird als `@rezept/shared` importiert (Alias in `vite.config.ts` und `tsconfig.json`). Dort liegen auch deren Tests.
- Datenbankschicht: `src/db/` (`ops.ts` Schreiboperationen, `store.ts` Zustand, `conflicts.ts`, `local.ts`, `types.ts`). Dokumenttypen: `recipe:`, `category:`, `image:`, `shop:`, `translation:` (Präfix der `_id`). Bilder sind PouchDB-Anhänge (Original max. 1600 px, Vorschau 400 px, beides JPEG).

## Regeln, die leicht übersehen werden

1. **Basis-Pfad:** Die App liegt unter `/Pinch/` (`BASE` in `vite.config.ts`). Keine absoluten Pfade wie `fetch("/…")` oder `href="/…"` im Code, die an der Wurzel der Domain landen würden. Assets nur über Vite einbinden, Seitenwechsel nur über den Hash-Router.
2. **Service Worker:** Er cached die gebaute App. Nach Änderungen immer mit `npm run build` und `npm run preview` im Browser prüfen, auch offline (Neuladen ohne Netz).
3. **Datenmodell:** Ändert sich die Struktur eines Dokumenttyps, `SCHEMA_VERSION` in `src/shared/model.ts` erhöhen und die Migration in `src/shared/migrate.ts` ergänzen, mit Test.
4. **Bilder auf iOS:** Safari lehnt Blobs in IndexedDB teilweise ab (beim Schwesterprojekt TripBase am 11.12.2026 bestätigt: „Error preparing Blob/File data“). Alles, was Bilder speichert oder einliest, auf einem echten iPhone prüfen; notfalls als Bytes (ArrayBuffer) speichern.
5. **Keine Geheimnisse, keine Server-Zugangsdaten** im Repo (öffentlich, Git-Historie bleibt).
6. **Deutsche Texte:** Alle sichtbaren Texte bleiben Deutsch.
7. **Kein Server, keine Cloud-Dienste:** Daten verlassen das Gerät nur als Datei, die der Nutzer selbst teilt. Einzige Ausnahme (vom Nutzer gewünscht, wie in TripBase): „Bild vorschlagen“ (`src/lib/wikimedia.ts`) fragt auf Tippen frei lizenzierte Fotos direkt bei Wikimedia Commons ab; es geht nur der Suchbegriff hinaus (ohne Cookies, ohne Referrer), das gewählte Bild wird lokal gespeichert. Keine weiteren Fremdanfragen einbauen. Neue Laufzeit-Abhängigkeiten nur nach Absprache. (Abgesprochen: Tesseract.js und pdf.js für Foto und PDF, beide nur als Dateien aus `public/vendor/`, nichts von einem CDN.)
8. **Handy zuerst:** Bedienelemente mindestens 44 px, Safe-Area-Abstände (`env(safe-area-inset-*)`) beachten.
9. **Start nicht ohne Diagnose:** Der Startbildschirm (`src/pages/Splash.tsx`, `src/lib/startup.ts`) zeigt nach 6 s den hängenden Startschritt und eine Selbstprüfung von IndexedDB, nach 12 s lädt er einmal neu. Auf dem iPhone blieb der Start bei „Rezepte werden geöffnet …“ hängen (12.12.2026, Ursache offen). Neue Startschritte in `init()` (`src/db/store.ts`) immer mit `startStep` benennen und nichts vor `ready` einbauen, das ohne Zeitlimit auf das Netz oder den Browser wartet.
10. **Texterkennung nur mit lokalen Pfaden:** Tesseract bekommt immer `workerPath`, `corePath`, `langPath` aus `vendorUrl()` (sonst lädt es von einem CDN). Die `.wasm`-Datei muss im selben Ordner wie der Kern liegen. `public/vendor/` nicht einchecken (wird erzeugt), Paketversionen in `package.json` fest eingetragen lassen.

## Starten und prüfen

- `npm install`, dann `npm run dev` (http://localhost:5173/Pinch/). `npm run vendor` kopiert die Erkennungsdateien nach `public/vendor/` (läuft vor `dev` und `build` von selbst).
- `npm run typecheck`, `npm test`, `npm run build`. Vor jedem Pull Request alle drei.
- `npm run preview` zeigt die gebaute App unter http://localhost:4173/Pinch/.
- Die Datentests (`test/`) laufen gegen PouchDB im Arbeitsspeicher (`test/helpers.ts`, Pakete `pouchdb-core`, `pouchdb-adapter-memory`, `pouchdb-mapreduce`, `pouchdb-replication` nur als Entwicklungsabhängigkeit). Zwei solcher Datenbanken lassen sich mit `a.sync(b)` abgleichen.
- Browsertest in der Cloud-Umgebung: Chrome liegt unter `/usr/bin/google-chrome` (z. B. mit `playwright-core` und `executablePath`). Bisher gibt es keinen eingecheckten Browsertest.

## Arbeitsweise

- Eigener Branch, kleine Commits mit kurzer deutscher Beschreibung, Änderungen per Pull Request.
- Dokumentation gehört als Markdown ins Repo (README, CHANGELOG, `CLAUDE.md`), nicht als PDF oder ZIP.
- Ehrlich berichten, was getestet wurde und was nicht. Bisher nur Chrome (headless); kein echtes iPhone, keine Safari-Prüfung.
- Der Nutzer schreibt knappe deutsche Anweisungen und erwartet selbständige Ausführung. Bei größeren Vorhaben erst Optionen vorschlagen und auf das Startsignal warten.
