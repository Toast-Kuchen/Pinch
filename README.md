# Pinch – Rezeptverwaltung

Private Rezeptsammlung als Progressive Web App (PWA): React und TypeScript, die Daten liegen lokal auf dem Gerät (PouchDB auf IndexedDB), nach dem ersten Laden läuft alles offline. Oberfläche auf Deutsch, iPhone zuerst.

**Live:** https://toast-kuchen.github.io/Pinch/ (GitHub Pages, gebaut aus `main`)

> **Stand (Version 2.1.0):** Pinch läuft komplett ohne Server. Alle Daten liegen auf dem Gerät, Anmeldung, Sync, Server-Import und automatische Übersetzung sind entfernt. Sichern und Rezepte auf ein anderes Gerät bringen geht über eine Datei; der echte Abgleich zweier Telefone (Änderungen vergleichen) kommt als Nächstes (siehe „Fahrplan“).

## Funktionen

- Rezepte anlegen, bearbeiten, löschen; Kategorien, Favoriten
- Ein Bild zu jedem Rezept: Foto aufnehmen, aus den Fotos wählen oder „Bild vorschlagen“ (frei lizenzierte Fotos von Wikimedia Commons zur Auswahl, mit Urheber und Lizenz); ohne Foto erscheint ein farbiges Standardbild
- Suche nach Name, Zutat (auch mehrere), Kategorie, Favoriten
- Portionsumrechnung (das gespeicherte Original bleibt unverändert)
- Einkaufsliste (zusammenführen, abhaken)
- Rezept aus eingefügtem Text übernehmen, auch von Webseiten per Copy and paste (mit Vorschau und Duplikatwarnung)
- Mehrsprachig: Original bleibt, Übersetzung (von Hand) verknüpft und umschaltbar
- Sicherung als Datei und Einlesen (ergänzt nur fehlende Einträge)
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
| `src/` | App: `pages/`, `components/`, `db/` (PouchDB, Operationen, Konflikte), `lib/` (u. a. Bilder, Bildvorschläge, Start-Diagnose), `main.tsx`, `styles.css` |
| `src/shared/` | reine Funktionen ohne Seiteneffekte (Datenmodell, Mengen und Einheiten, Skalierung, Suche, Einkaufsliste, Duplikate, Text-Parser, schema.org, Konfliktvergleich) mit eigenen Tests; Import als `@rezept/shared` |
| `public/` | Symbole und Favicon |
| `test/` | Datentests der Datenbankschicht (laufen gegen PouchDB im Arbeitsspeicher, ohne Browser und Server) |
| `CLAUDE.md` | Arbeitsregeln für Claude Code |

## Teststand

Geprüft in einer Linux-Umgebung: Typprüfung, 124 Tests (88 Bibliothek, 11 Daten, 8 Abgleich und Konflikte zwischen zwei Datenbanken, 6 Start, 11 Bilder), Produktions-Build und Browsertests in Chrome unter `/Pinch/` (Rezept mit Bild speichern, Import aus Text mit Duplikatwarnung, Sicherung herunterladen, alle Daten löschen, Sicherung einlesen, Bild wieder da, Service Worker, Neuladen ohne Netz, keine Anfragen an `/api` oder `/db`; Bildvorschläge mit nachgebildetem Wikimedia, Standardbild, offline). Auf dem iPhone lief Version 1.0.0 als installierte App; im Safari-Tab hing der Start zunächst (dafür gibt es seit 2.0.1 eine Diagnose). **Nicht geprüft:** die echte Wikimedia-Schnittstelle, Bilder speichern auf iOS, größere Sammlungen.

## Fahrplan

Pinch läuft künftig ganz ohne Server. Backup und Abgleich zwischen Telefonen laufen über eine Datei:

1. ~~Server-Teile entfernen~~ (erledigt in 2.0.0).
2. Export und Import mit Änderungshistorie: neue Rezepte ergänzen, geänderte mit Differenzen zeigen, Löschungen nachfragen. Die Einkaufsliste bleibt pro Telefon.
3. Foto- und PDF-Import direkt im Gerät (Texterkennung lokal).
4. Webseitenimport: heute per eingefügtem Text, den Parser mit echten Beispielen schärfen, danach weitere Wege.
