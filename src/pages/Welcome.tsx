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
          <Icon name="download" />
          <div>
            <strong>App installieren</strong>
            {ios ? (
              <p className="muted">{isStandalone() ? "Du nutzt die App bereits vom Home-Bildschirm. Sehr gut!" : "Tippe in Safari unten auf Teilen (Quadrat mit Pfeil) und wähle „Zum Home-Bildschirm“. Lege Rezepte erst danach an – im Safari-Tab und in der installierten App sind die Daten getrennt."}</p>
            ) : (
              <p className="muted">Im Browser-Menü findest du „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.</p>
            )}
          </div>
        </li>
        <li>
          <Icon name="image" />
          <div>
            <strong>Ein Foto zu jedem Rezept</strong>
            <p className="muted">Nach dem Anlegen schlägt die App passende Fotos von Wikimedia Commons vor (nur mit Netz, dafür geht der Suchbegriff an Wikimedia). Du kannst auch selbst fotografieren. Ohne Foto zeigt das Rezept ein farbiges Standardbild.</p>
          </div>
        </li>
        <li>
          <Icon name="file" />
          <div>
            <strong>Sichern und Geräte abgleichen</strong>
            <p className="muted">Es gibt keinen Server. Unter <a href={href("einstellungen")}>Mehr</a> sicherst du alle Rezepte und Bilder als Datei, z. B. in iCloud Drive oder auf dem NAS. Dieselbe Datei bringt Rezepte auf ein anderes Gerät: Beim Einlesen siehst du vorher, was neu ist und was sich ändert.</p>
          </div>
        </li>
      </ol>
      <div className="row">
        <button className="btn primary" onClick={() => void done()} data-testid="welcome-done">Los geht’s</button>
      </div>
      {!app.prefs.welcomeSeen && <p className="muted small">Diese Einführung erscheint nur einmal.</p>}
    </div>
  );
}
