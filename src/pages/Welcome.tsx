import { Header, Icon } from "../components/index.js";
import { setPrefs, useApp } from "../db/store.js";
import { isIos, isStandalone } from "../lib/format.js";
import { href, navigate } from "../lib/router.js";

export function Welcome() {
  const app = useApp();
  const ios = isIos();
  const done = async () => {
    await setPrefs({ welcomeSeen: true });
    navigate("/", { replace: true });
  };
  return (
    <div className="page welcome">
      <Header title="Willkommen bei deinen Rezepten" />
      <p>Deine private Rezeptsammlung. Sie liegt <strong>komplett auf diesem Gerät</strong> – du kannst Rezepte auch ohne Netz öffnen, suchen, umrechnen und die Einkaufsliste im Laden benutzen.</p>
      <ol className="welcome-steps">
        <li>
          <Icon name="cloud" />
          <div>
            <strong>Mit dem Heimserver abgleichen</strong>
            <p className="muted">Öffne im Heimnetz die <a href={href("einstellungen")}>Einstellungen</a> und melde dich an. Danach werden Rezepte automatisch zwischen deinen Geräten abgeglichen, solange die App geöffnet ist.</p>
          </div>
        </li>
        <li>
          <Icon name="download" />
          <div>
            <strong>App installieren</strong>
            {ios ? (
              <p className="muted">{isStandalone() ? "Du nutzt die App bereits vom Home-Bildschirm. Sehr gut!" : "Tippe in Safari unten auf Teilen (Quadrat mit Pfeil) und wähle „Zum Home-Bildschirm“. Nur so bleiben die Daten dauerhaft erhalten."}</p>
            ) : (
              <p className="muted">Im Browser-Menü findest du „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.</p>
            )}
          </div>
        </li>
        <li>
          <Icon name="warn" />
          <div>
            <strong>Konflikte siehst du – nichts geht still verloren</strong>
            <p className="muted">Wird dasselbe Rezept auf zwei Geräten gleichzeitig geändert, zeigt die App beide Fassungen und du entscheidest.</p>
          </div>
        </li>
      </ol>
      <div className="row">
        <button className="btn primary" onClick={() => void done()} data-testid="welcome-done">Los geht’s</button>
        <a className="btn" href={href("einstellungen")} onClick={() => void setPrefs({ welcomeSeen: true })}>Jetzt anmelden</a>
      </div>
      {!app.prefs.welcomeSeen && <p className="muted small">Diese Einführung erscheint nur einmal.</p>}
    </div>
  );
}
