# Änderungsprotokoll

## 1.0.0 – 11.12.2026 – Übernahme ins Repo, lauffähig unter GitHub Pages

- Quellcode aus dem Programmpaket vom 25.11.2026 (Frontend und gemeinsame Bibliothek) als Ein-Paket-Projekt übernommen: `src/`, `src/shared/`, `public/`, `test/`.
- Server, Docker, Skripte, Konfiguration und PDF-Dokumentation des früheren Pakets sind nicht Teil dieses Repos.
- Pfad `/Pinch/` für GitHub Pages (Vite-`base`, Manifest, Service Worker). Vorher zeigte die Seite nur eine weiße Seite, weil Quellversion und Build-Ausgabe vermischt im Hauptordner lagen.
- Build und Veröffentlichung per GitHub Actions (`.github/workflows/pages.yml`).
- Seite zum Heimserver-Zertifikat entfernt (gibt es ohne Server nicht mehr).
- Test `conflicts.test.ts`: Typ angepasst, damit die Typprüfung auch die Tests umfasst.
- Entfernt: `server.mjs` (Testumgebung mit fest eingetragenen Zugangsdaten), doppelte Dateien („(2)“ bis „(8)“), eingecheckte Build-Ausgabe.
- Teststand: Typprüfung, 108 Tests, Build, Browsertest in Chrome (siehe README). iPhone/Safari nicht geprüft.
