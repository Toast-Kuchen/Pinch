# Änderungsprotokoll

## 2.0.1 – 12.12.2026 – Start auf dem iPhone absichern

Auf einem iPhone blieb die Seite bei „Rezepte werden geöffnet …“ stehen (Version 1.0.0 auf GitHub Pages). Die Ursache ist noch nicht bestätigt: Safari lässt IndexedDB-Anfragen mancherorts ohne Fehlermeldung hängen. Diese Version macht den Hänger sichtbar und versucht, ihn abzufangen.

- Startschritte werden mitgeführt („Speicher aufwecken“, „Datenbank öffnen“, „Geräte-Kennung lesen“, „Einstellungen lesen“, „Rezepte laden“). Bei einem Fehler nennt die Fehlerseite den Schritt.
- Dauert der Start länger als 6 Sekunden, zeigt der Startbildschirm den hängenden Schritt, eine Selbstprüfung des Gerätespeichers (IndexedDB öffnen, Text, Bytes und Blob speichern, jeweils ohne PouchDB), Umgebungsangaben (Version, Tab oder installiert, Service Worker, Browser) und einen Knopf „Neu laden“.
- Nach 12 Sekunden lädt die Seite einmal automatisch neu (einmal pro Sitzung; der Merker wird nach erfolgreichem Start gelöscht).
- Vor dem Öffnen der Datenbank wird kurz eine unwichtige Datenbank (`pinch-warmup`) geöffnet (höchstens 2,5 Sekunden Wartezeit), ein bekannter Kniff gegen die hängende erste Anfrage unter iOS.
- Neu: `src/lib/startup.ts`, `src/pages/Splash.tsx`, `test/startup.test.ts` (6 Tests).
- Teststand: Typprüfung, 113 Tests, Build, Browsertest in Chrome mit künstlich hängender IndexedDB (nur eine Datenbank, alle Datenbanken, nur beim ersten Laden) und künstlich scheiterndem Blob-Schreiben. Echtes iPhone/Safari nicht geprüft; ob der Hänger damit behoben ist, ist offen.

## 2.0.0 – 12.12.2026 – Ohne Server

Pinch braucht keinen Server mehr. Alle Daten liegen auf dem Gerät.

- Entfernt: Synchronisation mit CouchDB (`src/db/sync.ts`), Server-API (`src/lib/api.ts`), Anmeldung, Abschnitte „Synchronisation“ und „Server und Sicherung“ in den Einstellungen, Sync-Punkt und Hinweisleisten (Offline, „Nicht angemeldet“), Bildsuche (`ImageSearchSheet.tsx`), Bilder von Webseiten übernehmen, automatische Übersetzung, Server-Import (Foto, PDF, Webseite).
- Import: nur noch „Text einfügen“ (läuft komplett im Gerät). Webseiten gehen per Copy and paste. Foto und PDF kommen später direkt im Gerät wieder.
- Übersetzung: nur noch von Hand (Vorlage aus dem Original).
- Texte: Willkommensseite, Einstellungen, Leer-Hinweise, Lösch- und Konflikttexte ohne Server und Synchronisation. Die Einstellungen beginnen mit „Sicherung“.
- „Lokale Kopie zurücksetzen“ heißt jetzt „Alle Daten auf diesem Gerät löschen“ und warnt, dass nur eine Sicherungsdatei die Daten zurückholt (es gibt keine Kopie auf einem Server mehr).
- Datenmodell unverändert (`SCHEMA_VERSION` bleibt 1), Datenbank `rezepte` und Dateiformat der Sicherung unverändert: bestehende Daten und Sicherungen funktionieren weiter.
- Tests: Datentests laufen gegen PouchDB im Arbeitsspeicher statt gegen einen CouchDB-Ersatz. `test/sync.test.ts` wurde zu `test/conflicts.test.ts` (Abgleich zweier Datenbanken direkt, Konfliktbehandlung, Historie mit `new_edits:false`). `tools/testcouch.mjs`, `express` und `pouchdb-server` entfallen (269 Pakete weniger).
- Teststand: Typprüfung, 107 Tests, Build, Browsertest in Chrome (siehe README). iPhone/Safari nicht geprüft.

## 1.0.0 – 11.12.2026 – Übernahme ins Repo, lauffähig unter GitHub Pages

- Quellcode aus dem Programmpaket vom 25.11.2026 (Frontend und gemeinsame Bibliothek) als Ein-Paket-Projekt übernommen: `src/`, `src/shared/`, `public/`, `test/`.
- Server, Docker, Skripte, Konfiguration und PDF-Dokumentation des früheren Pakets sind nicht Teil dieses Repos.
- Pfad `/Pinch/` für GitHub Pages (Vite-`base`, Manifest, Service Worker). Vorher zeigte die Seite nur eine weiße Seite, weil Quellversion und Build-Ausgabe vermischt im Hauptordner lagen.
- Build und Veröffentlichung per GitHub Actions (`.github/workflows/pages.yml`).
- Seite zum Heimserver-Zertifikat entfernt (gibt es ohne Server nicht mehr).
- Test `conflicts.test.ts`: Typ angepasst, damit die Typprüfung auch die Tests umfasst.
- Entfernt: `server.mjs` (Testumgebung mit fest eingetragenen Zugangsdaten), doppelte Dateien („(2)“ bis „(8)“), eingecheckte Build-Ausgabe.
- Teststand: Typprüfung, 108 Tests, Build, Browsertest in Chrome (siehe README). iPhone/Safari nicht geprüft.
