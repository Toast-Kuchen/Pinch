import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // pouchdb-browser benötigt das npm-Paket "events" (Vite ersetzt sonst das Node-Modul durch einen leeren Platzhalter)
  resolve: { alias: { events: "events/events.js" } },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      includeAssets: ["apple-touch-icon.png", "favicon.svg", "zertifikat.html", "zertifikat.css"],
      manifest: {
        name: "Rezeptverwaltung",
        short_name: "Rezepte",
        description: "Private Rezeptsammlung – funktioniert offline",
        lang: "de",
        start_url: "/",
        scope: "/",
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
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest,woff2}"],
        navigateFallback: "/index.html",
        // API, Datenbank und Zertifikat dürfen nie aus dem Service-Worker-Cache beantwortet werden
        navigateFallbackDenylist: [/^\/api\//, /^\/db\//, /^\/ca\.crt/, /^\/zertifikat/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  build: { target: "es2020", sourcemap: false, chunkSizeWarningLimit: 900 },
  server: {
    proxy: {
      "/db": { target: "http://127.0.0.1:5984", rewrite: (p) => p.replace(/^\/db/, "") },
      "/api": "http://127.0.0.1:3000",
    },
  },
  test: { include: ["test/**/*.test.ts"], testTimeout: 60_000, pool: "forks" },
});
