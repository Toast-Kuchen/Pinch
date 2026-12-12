# Pinch – Rezeptverwaltung

Private Rezeptsammlung als Progressive Web App (PWA): React und TypeScript, die Daten liegen lokal auf dem Gerät (PouchDB auf IndexedDB), nach dem ersten Laden läuft alles offline. Oberfläche auf Deutsch, iPhone zuerst.

**Live:** https://toast-kuchen.github.io/Pinch/ (GitHub Pages, gebaut aus `main`)

> **Stand (Version 2.2.0):** Pinch läuft komplett ohne Server. Alle Daten liegen auf dem Gerät. Sicherung und Abgleich zwischen Telefonen laufen über eine Datei: Beim Einlesen zeigt die App vorab, was neu ist, was sich ändert und was sich widerspricht. Als Nächstes kommen Foto- und PDF-Import (siehe „Fahrplan“).

## Funktionen

- Rezepte anlegen, bearbeiten, löschen; Kategorien, Favoriten
- Ein Bild zu jedem Rezept: Foto aufnehmen, aus den Fotos wählen oder „Bild vorschlagen“ (frei lizenzierte Fotos von Wikimedia Commons zur Auswahl, mit Urheber und Lizenz); ohne Foto erscheint ein farbiges Standardbild
- Suche nach Name, Zutat (auch mehrere), Kategorie, Favoriten
- Portionsumrechnung (das gespeicherte Original bleibt unverändert)
- Einkaufsliste (zusammenführen, abhaken)
- Rezept aus eingefügtem Text übernehmen, auch von Webseiten per Copy and paste (mit Vorschau und Duplikatwarnung)
- Mehrsprachig: Original bleibt, Übersetzung (von Hand) verknüpft und umschaltbar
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
| `src/` | App: `pages/`, `components/`, `db/` (PouchDB, Operationen, Konflikte, Abgleich per Datei in `transfer.ts`), `lib/` (u. a. Bilder, Bildvorschläge, Start-Diagnose), `main.tsx`, `styles.css` |
| `src/shared/` | reine Funktionen ohne Seiteneffekte (Datenmodell, Mengen und Einheiten, Skalierung, Suche, Einkaufsliste, Duplikate, Text-Parser, schema.org, Konfliktvergleich, Versionsvergleich für den Abgleich) mit eigenen Tests; Import als `@rezept/shared` |
| `public/` | Symbole und Favicon |
| `test/` | Datentests der Datenbankschicht (laufen gegen PouchDB im Arbeitsspeicher, ohne Browser und Server) |
| `CLAUDE.md` | Arbeitsregeln für Claude Code |

## Teststand

Geprüft in einer Linux-Umgebung: Typprüfung, 158 Tests (105 Bibliothek, 11 Daten, 8 Konflikte zwischen zwei Datenbanken, 17 Abgleich per Datei, 6 Start, 11 Bilder), Produktions-Build und Browsertests in Chrome unter `/Pinch/` (Rezept mit Bild speichern, Import aus Text mit Duplikatwarnung, Sicherung herunterladen, alle Daten löschen, Sicherung einlesen, Bild wieder da, Service Worker, Neuladen ohne Netz, keine Anfragen an `/api` oder `/db`; Bildvorschläge mit nachgebildetem Wikimedia, Standardbild, offline; Abgleich per Datei mit zwei getrennten Geräten: neu, aktualisieren, Konflikt entscheiden und zurückspielen, Löschung nur nach Haken, alte Sicherung, kaputte Datei). Auf dem iPhone lief Version 1.0.0 als installierte App; im Safari-Tab hing der Start zunächst (dafür gibt es seit 2.0.1 eine Diagnose). **Nicht geprüft:** die echte Wikimedia-Schnittstelle, Bilder speichern und einlesen auf iOS, größere Sammlungen (Dauer und Speicher beim Erzeugen und Einlesen großer Dateien).

## Fahrplan

Pinch läuft künftig ganz ohne Server. Backup und Abgleich zwischen Telefonen laufen über eine Datei:

1. ~~Server-Teile entfernen~~ (erledigt in 2.0.0).
2. ~~Export und Import mit Änderungshistorie~~ (erledigt in 2.2.0).
3. Foto- und PDF-Import direkt im Gerät (Texterkennung lokal).
4. Webseitenimport: heute per eingefügtem Text, den Parser mit echten Beispielen schärfen, danach weitere Wege.
