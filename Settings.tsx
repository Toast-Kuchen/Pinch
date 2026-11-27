import { useEffect, useState, type ReactNode } from "react";
import { APP_VERSION, SCHEMA_VERSION } from "@rezept/shared";
import {
  getState, login, logout, refreshStorage, renameDevice, resetLocalCopy, startSync, syncNow, useApp,
} from "../db/store.js";
import { Header, Icon, Spinner, confirmDialog, toast, type IconName } from "../components/index.js";
import { api, type Capabilities } from "../lib/api.js";
import { buildExport, download, importExport } from "../lib/backup.js";
import { fmtAgo, fmtBytes, fmtDateTime, isIos, isStandalone } from "../lib/format.js";
import { href } from "../lib/router.js";

const STATE_ICON: Record<string, IconName> = { synced: "check", syncing: "refresh", starting: "refresh", offline: "cloudoff", auth: "warn", error: "warn", paused: "cloud", idle: "cloud" };

export function Settings() {
  const app = useApp();
  const [name, setName] = useState(app.device.name);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [server, setServer] = useState<{ caps: Capabilities | null; backup: Awaited<ReturnType<typeof api.backupStatus>> | null; health: boolean | null } | null>(null);

  useEffect(() => setName(app.device.name), [app.device.name]);
  useEffect(() => { void refreshStorage(); }, []);

  const checkServer = async () => {
    setBusy("server");
    const [caps, backup, health] = await Promise.all([
      api.capabilities().catch(() => null),
      api.backupStatus().catch(() => null),
      api.health().then((h) => h.ok).catch(() => null),
    ]);
    setServer({ caps, backup, health });
    setBusy(null);
  };
  useEffect(() => { if (app.session === true) void checkServer(); }, [app.session]);

  const doLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr(null);
    setBusy("login");
    try {
      await login(user, pass);
      setPass("");
      toast("Angemeldet – die Synchronisation startet.", "ok");
    } catch (err) {
      setLoginErr((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const doSync = async () => {
    setBusy("sync");
    try {
      const r = await syncNow();
      toast(`Abgeglichen: ${r.pulled} empfangen, ${r.pushed} gesendet.`, "ok");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const doExport = async () => {
    setBusy("export");
    try {
      const { blob, count } = await buildExport();
      download(blob, `rezepte-sicherung-${new Date().toISOString().slice(0, 10)}.json`);
      toast(`${count} Einträge gesichert (${fmtBytes(blob.size)}).`, "ok");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  const doImport = async (f: File | undefined) => {
    if (!f) return;
    setBusy("import");
    try {
      const r = await importExport(await f.text());
      toast(`${r.added} Einträge ergänzt, ${r.skipped} waren schon vorhanden.`, "ok");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const doReset = async () => {
    const unsynced = app.sync.state !== "synced";
    const ok = await confirmDialog(
      `Die lokale Kopie auf diesem Gerät wird gelöscht und danach neu vom Heimserver geladen.${unsynced ? "\n\nACHTUNG: Der Stand ist nicht als „synchron“ bestätigt. Noch nicht übertragene Änderungen gehen verloren!" : ""}\n\nDie Daten auf dem Server bleiben unberührt.`,
      { title: "Lokale Kopie zurücksetzen?", confirmLabel: "Zurücksetzen", danger: true },
    );
    if (!ok) return;
    await resetLocalCopy();
    location.reload();
  };

  const st = app.storage;
  const lastBackup = server?.backup?.available ? (server.backup.status as { finishedAt?: string; ok?: boolean; nas?: { ok?: boolean; message?: string }; message?: string } | undefined) : undefined;

  return (
    <div className="page">
      <Header title="Einstellungen" sub={`Version ${APP_VERSION}`} />

      <Section title="Synchronisation" icon={STATE_ICON[app.sync.state] ?? "cloud"}>
        <p data-testid="sync-message"><strong>{app.sync.message}</strong></p>
        <p className="muted small">Zuletzt synchron: {fmtDateTime(app.sync.lastSyncAt)}. Alle Rezepte liegen komplett auf diesem Gerät; die Synchronisation mit dem Heimserver läuft nur, solange die App geöffnet ist.</p>
        {app.session === true ? (
          <div className="row wrap">
            <button className="btn primary" disabled={!!busy} onClick={() => void doSync()}><Icon name="refresh" size={18} /> Jetzt synchronisieren</button>
            <button className="btn" onClick={() => void logout()}>Abmelden</button>
          </div>
        ) : (
          <form onSubmit={(e) => void doLogin(e)} className="col" aria-label="Anmeldung am Heimserver">
            <div className="field"><label htmlFor="lg-user">Benutzername</label><input id="lg-user" autoComplete="username" autoCapitalize="none" autoCorrect="off" value={user} onChange={(e) => setUser(e.target.value)} /></div>
            <div className="field"><label htmlFor="lg-pass">Passwort</label><input id="lg-pass" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></div>
            {loginErr && <p className="error-text" role="alert">{loginErr}</p>}
            <button className="btn primary" type="submit" disabled={busy === "login" || !user || !pass}>{busy === "login" ? "Melde an …" : "Anmelden und synchronisieren"}</button>
            {app.session === "offline" && <p className="muted small">Der Server ist nicht erreichbar. Anmelden geht nur im Heimnetz. Die App funktioniert bis dahin offline mit der lokalen Kopie.</p>}
          </form>
        )}
        {(app.sync.state === "error" || app.sync.state === "offline") && <button className="btn ghost small-btn" onClick={() => void startSync()}>Erneut verbinden</button>}
      </Section>

      <Section title="Konflikte" icon="warn">
        {app.conflicts.length === 0 ? <p className="muted">Keine Konflikte.</p> : <p><a href={href("konflikte")} data-testid="conflicts-link">{app.conflicts.length} Konflikt(e) prüfen →</a></p>}
      </Section>

      <Section title="Dieses Gerät" icon="users">
        <div className="field">
          <label htmlFor="dev-name">Gerätename</label>
          <div className="row">
            <input id="dev-name" className="grow" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={!name.trim() || name === app.device.name} onClick={() => void renameDevice(name).then(() => toast("Gerätename gespeichert.", "ok"))}>Speichern</button>
          </div>
          <small className="muted">Er erscheint bei Konflikten („geändert auf …“). Geräte-ID: <code>{app.device.id}</code></small>
        </div>
        <dl className="kv">
          <dt>Rezepte lokal</dt><dd>{app.recipes.length}</dd>
          <dt>Bilder lokal</dt><dd>{app.images.size}</dd>
          <dt>Speicherplatz belegt</dt><dd>{st.usage !== null ? `${fmtBytes(st.usage)}${st.quota ? ` von ${fmtBytes(st.quota)}` : ""}` : "unbekannt"}</dd>
          <dt>Dauerhafter Speicher</dt>
          <dd>{st.persisted === true ? "Ja – der Browser löscht die Daten nicht automatisch." : st.persisted === false ? "Nein – der Browser darf Daten bei Platzmangel löschen." : "Unbekannt"}</dd>
        </dl>
        {st.persisted === false && <button className="btn" onClick={() => void refreshStorage(true).then(() => (getState().storage.persisted ? toast("Dauerhafter Speicher aktiviert.", "ok") : toast("Der Browser hat dauerhaften Speicher nicht gewährt. Installiere die App auf dem Home-Bildschirm.", "error")))}>Dauerhaften Speicher anfordern</button>}
        {isIos() && !isStandalone() && (
          <p className="banner warn small">
            <strong>iPhone/iPad:</strong> Safari kann Webseiten-Daten nach etwa 7 Tagen ohne Nutzung löschen. Installiere die App deshalb über Teilen → „Zum Home-Bildschirm“. Dort bleiben die Daten erhalten – und es gibt zusätzlich die Sicherung auf dem Heimserver.
          </p>
        )}
      </Section>

      <Section title="Server und Sicherung" icon="cloud">
        {app.session !== true ? <p className="muted">Nach der Anmeldung siehst du hier den Zustand des Servers und der letzten Sicherung.</p> : busy === "server" ? <Spinner label="Prüfe Server …" /> : (
          <>
            <dl className="kv">
              <dt>Server</dt><dd>{server?.health === true ? "erreichbar" : server?.health === false ? "meldet Probleme" : "nicht erreichbar"}{server?.caps ? ` (v${server.caps.version})` : ""}</dd>
              <dt>Texterkennung (OCR)</dt><dd>{server?.caps ? (server.caps.ocr.available ? `verfügbar (${server.caps.ocr.languages.join(", ") || "–"})` : "nicht verfügbar") : "–"}</dd>
              <dt>PDF-Import</dt><dd>{server?.caps ? (server.caps.pdf.available ? `verfügbar${server.caps.pdf.scans ? " (auch Scans)" : ""}` : "nicht verfügbar") : "–"}</dd>
              <dt>Übersetzung</dt><dd>{server?.caps ? (server.caps.translate.available ? server.caps.translate.provider : "nicht eingerichtet (optional)") : "–"}</dd>
              <dt>Letzte Sicherung</dt>
              <dd>
                {server?.backup?.available ? (
                  <>
                    {lastBackup?.ok === false ? <span className="error-text">fehlgeschlagen</span> : "erfolgreich"}
                    {lastBackup?.finishedAt ? `, ${fmtDateTime(lastBackup.finishedAt)}` : server.backup.fileAgeSeconds !== undefined ? `, ${fmtAgo(server.backup.fileAgeSeconds)}` : ""}
                    {lastBackup?.nas ? `; NAS: ${lastBackup.nas.ok ? "ok" : lastBackup.nas.message || "Fehler"}` : ""}
                  </>
                ) : "noch keine Sicherung gemeldet"}
              </dd>
            </dl>
            <button className="btn ghost small-btn" onClick={() => void checkServer()}>Neu prüfen</button>
          </>
        )}
      </Section>

      <Section title="Sicherung auf diesem Gerät" icon="download">
        <p className="muted small">Zusätzliche Datei-Sicherung aller Rezepte und Bilder, unabhängig vom Server. Bewahre sie z. B. in iCloud Drive oder auf dem NAS auf.</p>
        <div className="row wrap">
          <button className="btn" disabled={!!busy} onClick={() => void doExport()}><Icon name="download" size={18} /> Alles als Datei sichern</button>
          <label className="btn file-btn"><Icon name="plus" size={18} /> Sicherung einlesen
            <input type="file" accept="application/json,.json" hidden onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        <p className="muted small">Das Einlesen ergänzt nur fehlende Einträge und überschreibt nichts.</p>
      </Section>

      <Section title="Kategorien und Verbindung" icon="tag">
        <ul className="plain-list">
          <li><a className="list-row" href={href("kategorien")}><span className="grow">Kategorien verwalten</span><Icon name="right" /></a></li>
          <li><a className="list-row" href="/zertifikat.html"><span className="grow">Sicheres Zertifikat installieren (Hilfe)</span><Icon name="right" /></a></li>
          <li><a className="list-row" href={href("willkommen")}><span className="grow">Einführung nochmal ansehen</span><Icon name="right" /></a></li>
        </ul>
      </Section>

      <Section title="Fehlerbehebung" icon="info">
        <p className="muted small">App-Version {APP_VERSION}, Datenschema {SCHEMA_VERSION}. {app.updateReady ? "Eine neue Version steht bereit." : ""}</p>
        <p className="muted small">Wenn die Daten auf diesem Gerät beschädigt wirken, kannst du die lokale Kopie zurücksetzen und neu vom Heimserver laden.</p>
        <button className="btn danger-outline" onClick={() => void doReset()}>Lokale Kopie zurücksetzen …</button>
      </Section>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="card settings-section">
      <h2><Icon name={icon} size={20} /> {title}</h2>
      {children}
    </section>
  );
}
