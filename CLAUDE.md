# CLAUDE.md – Pinch (Rezeptverwaltung)

Private Rezeptsammlung als installierbare Web-App (PWA), offline-first, iPhone zuerst, deutsche Oberfläche.
Live: https://toast-kuchen.github.io/Pinch/ (GitHub Pages aus `main`, per GitHub Actions gebaut; öffentliches Repo – keine Geheimnisse committen).
Version 2.2.0 (`APP_VERSION` in `src/shared/index.ts`, `version` in `package.json`).

## Ziel und Stand

- Pinch läuft **ohne Server**: kein Raspberry-Pi-Dienst, kein CouchDB, kein Docker, keine Anmeldung. Alle Daten liegen auf dem Gerät. Backup und Abgleich zwischen Telefonen laufen über eine Datei (Export/Import).
- Das Repo wurde aus dem Programmpaket vom 25.11.2026 übernommen (früher Monorepo mit Backend). Seit 2.0.0 sind alle Server-Teile aus dem Frontend entfernt (Sync, Anmeldung, Server-API, Server-Import, Bildsuche, automatische Übersetzung). Es gibt keine Anfragen an `/api` oder `/db` mehr; nicht wieder einbauen.
- **Bilder:** Jedes Rezept zeigt ein Bild: eigenes Foto, ein Vorschlag von Wikimedia Commons oder das Standardbild (`RecipeCover` in `src/components/ui.tsx`, Farbe und Buchstabe aus dem Rezeptnamen). Ein neues Rezept ohne Bild bekommt nach dem Speichern einmal die Auswahl angeboten (`src/lib/imagePrompt.ts`). Gespeichert wird weiter ohne Bildzwang.
- **Heute im Import:** nur Text einfügen (auch für Webseiten per Copy and paste). Foto und PDF folgen (Fahrplan 3). Übersetzung nur von Hand (Vorlage aus dem Original).
- **Abgleich per Datei (seit 2.2.0):** Die Datei (`EXPORT_VERSION` 2, `src/db/transfer.ts`) enthält pro Dokument alle aktuellen Versionen mit Revisionskette, Löschvermerke und Bilder als Base64. Beim Einlesen vergleicht `analyzeFile` die Ketten (`src/shared/syncplan.ts`, reine Funktion `classify`) und zeigt eine Vorschau (`src/pages/FileSync.tsx`, Route `#/abgleich`); geschrieben wird erst nach Bestätigung, mit `new_edits:false` (gleiche Revisionen wie auf dem anderen Gerät). Regeln: Fortsetzung = aktualisieren; unabhängig geändert = Konflikt (beide Fassungen bleiben, Entscheidung in der Konfliktansicht); gleicher Inhalt mit anderem Verlauf wird still zusammengeführt; **Löschungen werden nur nach Haken übernommen** (Vorauswahl aus); hier gelöscht und dort weiter bearbeitet = Wiederherstellen anbieten; Kategorien gleichen Namens: die kleinere ID gilt auf beiden Geräten; Einkaufsliste nur auf ausdrücklichen Wunsch (ergänzen, nie abgleichen); entfernte Übersetzungen und Bilder werden nicht abgeglichen. Alte Dateien (Version 1, ohne Verlauf) werden nur ergänzt. Wer die Dateiformat ändert, erhöht `EXPORT_VERSION` und liest ältere Fassungen weiter.
- Anforderungen (unverändert): Rezepte, Kategorien, Favoriten, Bilder (jedes Rezept hat mindestens eins), Suche nach Name, Zutaten, Kategorie, Portionsumrechnung ohne das Original zu ändern, Einkaufsliste (pro Telefon, wird nicht abgeglichen), Import aus Text, Foto, PDF und Webseite mit bearbeitbarer Vorschau und Duplikatwarnung, Mehrsprachigkeit (Original bleibt, Übersetzung verknüpft), nichts geht still verloren (Löschvermerke, sichtbare Konflikte).

## Fahrplan

1. ~~Server-Teile entfernen~~ (erledigt in 2.0.0).
2. ~~Abgleich per Datei~~ (erledigt in 2.2.0).
3. **Foto- und PDF-Import im Gerät** (Tesseract.js, pdf.js), wie im Schwesterprojekt TripBase.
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
7. **Kein Server, keine Cloud-Dienste:** Daten verlassen das Gerät nur als Datei, die der Nutzer selbst teilt. Einzige Ausnahme (vom Nutzer gewünscht, wie in TripBase): „Bild vorschlagen“ (`src/lib/wikimedia.ts`) fragt auf Tippen frei lizenzierte Fotos direkt bei Wikimedia Commons ab; es geht nur der Suchbegriff hinaus (ohne Cookies, ohne Referrer), das gewählte Bild wird lokal gespeichert. Keine weiteren Fremdanfragen einbauen. Neue Laufzeit-Abhängigkeiten nur nach Absprache.
8. **Handy zuerst:** Bedienelemente mindestens 44 px, Safe-Area-Abstände (`env(safe-area-inset-*)`) beachten.
9. **Start nicht ohne Diagnose:** Der Startbildschirm (`src/pages/Splash.tsx`, `src/lib/startup.ts`) zeigt nach 6 s den hängenden Startschritt und eine Selbstprüfung von IndexedDB, nach 12 s lädt er einmal neu. Auf dem iPhone blieb der Start bei „Rezepte werden geöffnet …“ hängen (12.12.2026, Ursache offen). Neue Startschritte in `init()` (`src/db/store.ts`) immer mit `startStep` benennen und nichts vor `ready` einbauen, das ohne Zeitlimit auf das Netz oder den Browser wartet.

## Starten und prüfen

- `npm install`, dann `npm run dev` (http://localhost:5173/Pinch/).
- `npm run typecheck`, `npm test`, `npm run build`. Vor jedem Pull Request alle drei.
- `npm run preview` zeigt die gebaute App unter http://localhost:4173/Pinch/.
- Die Datentests (`test/`) laufen gegen PouchDB im Arbeitsspeicher (`test/helpers.ts`, Pakete `pouchdb-core`, `pouchdb-adapter-memory`, `pouchdb-mapreduce`, `pouchdb-replication` nur als Entwicklungsabhängigkeit). Zwei solcher Datenbanken lassen sich mit `a.sync(b)` abgleichen.
- Browsertest in der Cloud-Umgebung: Chrome liegt unter `/usr/bin/google-chrome` (z. B. mit `playwright-core` und `executablePath`). Bisher gibt es keinen eingecheckten Browsertest.

## Arbeitsweise

- Eigener Branch, kleine Commits mit kurzer deutscher Beschreibung, Änderungen per Pull Request.
- Dokumentation gehört als Markdown ins Repo (README, CHANGELOG, `CLAUDE.md`), nicht als PDF oder ZIP.
- Ehrlich berichten, was getestet wurde und was nicht. Bisher nur Chrome (headless); kein echtes iPhone, keine Safari-Prüfung.
- Der Nutzer schreibt knappe deutsche Anweisungen und erwartet selbständige Ausführung. Bei größeren Vorhaben erst Optionen vorschlagen und auf das Startsignal warten.
