import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App.js";
import { init, setUpdateReady } from "./db/store.js";
import { setUpdater } from "./lib/pwa.js";
import "./styles.css";

if ("serviceWorker" in navigator) {
  const update = registerSW({
    immediate: true,
    onNeedRefresh: () => setUpdateReady(true),
    onRegisterError: (e) => console.warn("Service Worker konnte nicht registriert werden:", e),
  });
  setUpdater(update);
}

void init();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
