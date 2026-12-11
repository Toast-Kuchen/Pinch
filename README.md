# Pinch – Rezeptverwaltung

Private Rezeptsammlung als Progressive Web App (PWA): React und TypeScript, die Daten liegen lokal auf dem Gerät (PouchDB auf IndexedDB), nach dem ersten Laden läuft alles offline. Oberfläche auf Deutsch, iPhone zuerst.

**Live:** https://toast-kuchen.github.io/Pinch/ (GitHub Pages, gebaut aus `main`)

> **Stand (Version 1.0.0, Übernahme):** Die App stammt aus dem Programmpaket vom 25.11.2026 und ist hier erstmals lauffähig. Der Server-Teil (Anmeldung, Sync, Import per Server, Bildsuche, Übersetzung) war nie Teil dieses Repos und wird auch nicht mehr gebraucht. Der Code dafür steckt noch im Frontend und wird in einem Folgeschritt entfernt (Details unter „Fahrplan“). Bis dahin zeigt die App Hinweise wie „Nicht angemeldet“, die man ignorieren kann.

## Funktionen

- Rezepte anlegen, bearbeiten, löschen; Kategorien, Favoriten, Bilder (Kamera oder Fotos)
- Suche nach Name, Zutat (auch mehrere), Kategorie, Favoriten
- Portionsumrechnung (das gespeicherte Original bleibt unverändert)
- Einkaufsliste (zusammenführen, abhaken)
- Rezept aus eingefügtem Text übernehmen (mit Vorschau und Duplikatwarnung)
- Mehrsprachig: Original bleibt, Übersetzung verknüpft und umschaltbar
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
| `src/` | App: `pages/`, `components/`, `db/` (PouchDB, Operationen, Konflikte, Sync), `lib/`, `main.tsx`, `styles.css` |
| `src/shared/` | reine Funktionen ohne Seiteneffekte (Datenmodell, Mengen und Einheiten, Skalierung, Suche, Einkaufsliste, Duplikate, Text-Parser, schema.org, Konfliktvergleich) mit eigenen Tests; Import als `@rezept/shared` |
| `public/` | Symbole und Favicon |
| `test/` | Datentests der Datenbankschicht (laufen gegen einen CouchDB-Ersatz aus `tools/testcouch.mjs`) |
| `tools/` | Testhilfen |
| `CLAUDE.md` | Arbeitsregeln für Claude Code |

## Teststand

Geprüft in einer Linux-Umgebung: Typprüfung, 108 Tests (88 Bibliothek, 11 Daten, 9 Sync), Produktions-Build und ein Browsertest in Chrome unter `/Pinch/` (Start, Rezept mit Bild speichern, Neuladen, Service Worker, Neuladen ohne Netz). **Nicht geprüft:** iPhone und Safari, Installation auf dem Home-Bildschirm, größere Sammlungen.

## Fahrplan

Pinch läuft künftig ganz ohne Server. Backup und Abgleich zwischen Telefonen laufen über eine Datei:

1. Server-Teile entfernen (Sync, Anmeldung, Server-Import, Bildsuche, automatische Übersetzung), Texte anpassen.
2. Export und Import mit Änderungshistorie: neue Rezepte ergänzen, geänderte mit Differenzen zeigen, Löschungen nachfragen. Die Einkaufsliste bleibt pro Telefon.
3. Foto- und PDF-Import direkt im Gerät (Texterkennung lokal).
4. Webseitenimport per eingefügtem Text, danach weitere Wege.
