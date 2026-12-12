import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/** Die App läuft auf GitHub Pages unter https://toast-kuchen.github.io/Pinch/ (Unterordner!). */
const BASE = "/Pinch/";

export default defineConfig({
  base: BASE,
  resolve: {
    alias: {
      // pouchdb-browser benötigt das npm-Paket "events" (Vite ersetzt sonst das Node-Modul durch einen leeren Platzhalter)
      events: "events/events.js",
      // gemeinsame Bibliothek liegt als Ordner im Repo
      "@rezept/shared": fileURLToPath(new URL("./src/shared/index.ts", import.meta.url)),
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      includeAssets: ["apple-touch-icon.png", "favicon.svg"],
      manifest: {
        name: "Rezeptverwaltung",
        short_name: "Rezepte",
        description: "Private Rezeptsammlung – funktioniert offline",
        lang: "de",
        start_url: BASE,
        scope: BASE,
        display: "standalone",
        orientation: "any",
        background_color: "#fbf7f1",
        theme_color: "#b4532a",
        categories: ["food", "lifestyle"],
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // wasm, gz und mjs: Texterkennung (Tesseract.js) und PDF (pdf.js) aus public/vendor, damit Foto- und PDF-Import offline laufen
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,webmanifest,woff2,wasm,gz}"],
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  build: { target: "es2020", sourcemap: false, chunkSizeWarningLimit: 900 },
  test: { include: ["test/**/*.test.ts", "src/**/*.test.ts"], testTimeout: 60_000, pool: "forks" },
});
