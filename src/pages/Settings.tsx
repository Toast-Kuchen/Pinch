import { useEffect, useState, type ReactNode } from "react";
import { APP_VERSION, MYMEMORY_DAILY_CHARS, SCHEMA_VERSION, isPlausibleEmail } from "@rezept/shared";
import { deleteAllData, getState, refreshStorage, renameDevice, setPrefs, useApp } from "../db/store.js";
import { Header, Icon, confirmDialog, toast, type IconName } from "../components/index.js";
import { buildExport, download } from "../lib/backup.js";
import { fmtBytes, isIos, isStandalone } from "../lib/format.js";
import { href } from "../lib/router.js";

export function Settings() {
  const app = useApp();
  const [name, setName] = useState(app.device.name);
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState(app.prefs.translateEmail);
  const emailTrim = email.trim();
  const emailOk = emailTrim === "" || isPlausibleEmail(emailTrim);

  useEffect(() => setName(app.device.name), [app.device.name]);
  useEffect(() => setEmail(app.prefs.translateEmail), [app.prefs.translateEmail]);
  useEffect(() => { void refreshStorage(); }, []);

  const doExport = async () => {
    setBusy("export");
    try {
      const { blob, count, name } = await buildExport();
      download(blob, name);
      toast(`${count} Einträge gesichert (${fmtBytes(blob.size)}).`, "ok");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  const doDeleteAll = async () => {
    const ok = await confirmDialog(
      "Alle Rezepte, Bilder, Kategorien, die Einkaufsliste und der Essensplan werden von diesem Gerät gelöscht.\n\nDas lässt sich nicht rückgängig machen. Zurückholen kannst du nur etwas, das du vorher als Datei gesichert hast.",
      { title: "Alle Daten auf diesem Gerät löschen?", confirmLabel: "Alles löschen", danger: true },
    );
    if (!ok) return;
    await deleteAllData();
    location.reload();
  };

  const st = app.storage;

  return (
    <div className="page">
      <Header title="Mehr" sub={`Version ${APP_VERSION}`} />

      <Section title="Sicherung und Abgleich" icon="download">
        <p className="muted small">Deine Rezepte und Bilder liegen nur auf diesem Gerät. Die Datei ist zugleich Sicherung und Weg auf ein anderes Gerät: auf dem einen Gerät erzeugen (z. B. in iCloud Drive, auf dem NAS oder per AirDrop ablegen), auf dem anderen einlesen. Vor dem Einlesen siehst du, was neu ist, was sich ändert und was sich widerspricht.</p>
        <div className="row wrap">
          <button className="btn primary" disabled={!!busy} onClick={() => void doExport()} data-testid="export"><Icon name="download" size={18} /> Alles als Datei sichern</button>
          <a className="btn" href={href("abgleich")} data-testid="to-sync"><Icon name="file" size={18} /> Datei einlesen</a>
        </div>
        <p className="muted small">Einkaufsliste und Essensplan gehören zum jeweiligen Gerät und werden nicht abgeglichen. Beide stehen in der Sicherungsdatei.</p>
      </Section>

      {app.conflicts.length > 0 && (
        <Section title="Konflikte" icon="warn">
          <p><a href={href("konflikte")} data-testid="conflicts-link">{app.conflicts.length === 1 ? "1 Konflikt prüfen →" : `${app.conflicts.length} Konflikte prüfen →`}</a></p>
        </Section>
      )}

      <Section title="Dieses Gerät" icon="users">
        <div className="field">
          <label htmlFor="dev-name">Gerätename</label>
          <div className="row">
            <input id="dev-name" className="grow" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={!name.trim() || name === app.device.name} onClick={() => void renameDevice(name).then(() => toast("Gerätename gespeichert.", "ok"))}>Speichern</button>
          </div>
          <small className="muted">Der Name hilft, später die Änderungen mehrerer Geräte auseinanderzuhalten. Geräte-ID: <code>{app.device.id}</code></small>
        </div>
        <dl className="kv">
          <dt>Rezepte</dt><dd>{app.recipes.length}</dd>
          <dt>Bilder</dt><dd>{app.images.size}</dd>
          <dt>Speicherplatz belegt</dt><dd>{st.usage !== null ? `${fmtBytes(st.usage)}${st.quota ? ` von ${fmtBytes(st.quota)}` : ""}` : "unbekannt"}</dd>
          <dt>Dauerhafter Speicher</dt>
          <dd>{st.persisted === true ? "Ja – der Browser löscht die Daten nicht automatisch." : st.persisted === false ? "Nein – der Browser darf Daten bei Platzmangel löschen." : "Unbekannt"}</dd>
        </dl>
        {st.persisted === false && <button className="btn" onClick={() => void refreshStorage(true).then(() => (getState().storage.persisted ? toast("Dauerhafter Speicher aktiviert.", "ok") : toast("Der Browser hat dauerhaften Speicher nicht gewährt. Installiere die App auf dem Home-Bildschirm.", "error")))}>Dauerhaften Speicher anfordern</button>}
        {isIos() && !isStandalone() && (
          <p className="banner warn small">
            <strong>iPhone/iPad:</strong> Safari kann Webseiten-Daten nach etwa 7 Tagen ohne Nutzung löschen. Installiere die App deshalb über Teilen → „Zum Home-Bildschirm“ und lege Rezepte nur dort an. Sichere sie außerdem regelmäßig als Datei (siehe oben).
          </p>
        )}
      </Section>

      <Section title="Übersetzung" icon="globe">
        <p className="muted small">„Ins Deutsche übersetzen“ in einem Rezept schickt den Text dieses Rezepts auf Tippen an den Dienst MyMemory (translated.net). Ohne Angabe erlaubt der Dienst etwa {MYMEMORY_DAILY_CHARS.anonymous.toLocaleString("de-DE")} Zeichen pro Tag (zwei bis drei Rezepte), mit einer E-Mail-Adresse etwa {MYMEMORY_DAILY_CHARS.withEmail.toLocaleString("de-DE")}.</p>
        <div className="field">
          <label htmlFor="tr-email">E-Mail-Adresse (freiwillig)</label>
          <div className="row">
            <input id="tr-email" type="email" inputMode="email" autoComplete="email" className="grow" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@beispiel.de" data-testid="translate-email" />
            <button type="button" className="btn" disabled={!emailOk || emailTrim === app.prefs.translateEmail} onClick={() => void setPrefs({ translateEmail: emailTrim }).then(() => toast(emailTrim ? "Adresse gespeichert." : "Adresse entfernt.", "ok"))} data-testid="translate-email-save">Speichern</button>
          </div>
          {!emailOk && <small className="error-text">Das sieht nicht wie eine E-Mail-Adresse aus.</small>}
          <small className="muted">Die Adresse dient dem Dienst nur als Kennung für das höhere Tageslimit. Sie liegt nur auf diesem Gerät, steht nicht in der Sicherungsdatei und wird nur beim Übersetzen mitgeschickt.</small>
        </div>
      </Section>

      <Section title="Einführung" icon="tag">
        <ul className="plain-list">
          {app.categories.length > 0 && (
            <li><a className="list-row" href={href("kategorien")} data-testid="old-categories-link"><span className="grow">Alte Kategorien aufräumen ({app.categories.length})</span><Icon name="right" /></a></li>
          )}
          <li><a className="list-row" href={href("willkommen")}><span className="grow">Einführung nochmal ansehen</span><Icon name="right" /></a></li>
        </ul>
      </Section>

      <Section title="Fehlerbehebung" icon="info">
        <p className="muted small">Datenschema {SCHEMA_VERSION}. {app.updateReady ? "Eine neue Version steht bereit." : "Die App ist auf dem neuesten Stand."}</p>
        <p className="muted small">Wenn die Daten auf diesem Gerät beschädigt wirken, kannst du alles löschen und danach eine Sicherungsdatei einlesen. Erstelle die Sicherung unbedingt vorher.</p>
        <button className="btn danger-outline" onClick={() => void doDeleteAll()}>Alle Daten auf diesem Gerät löschen …</button>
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
