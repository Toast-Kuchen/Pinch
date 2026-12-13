import { useEffect, type ReactNode } from "react";
import { getState, useApp } from "./db/store.js";
import { ConfirmHost, Icon, ToastHost, type IconName } from "./components/index.js";
import { applyUpdate } from "./lib/pwa.js";
import { href, useRoute } from "./lib/router.js";
import { Categories } from "./pages/Categories.js";
import { ConflictDetailPage, ConflictList } from "./pages/Conflicts.js";
import { FileSyncPage } from "./pages/FileSync.js";
import { ImportPage } from "./pages/Import.js";
import { RecipeEdit } from "./pages/RecipeEdit.js";
import { RecipeList } from "./pages/RecipeList.js";
import { RecipeView } from "./pages/RecipeView.js";
import { Settings } from "./pages/Settings.js";
import { Shopping } from "./pages/Shopping.js";
import { Splash } from "./pages/Splash.js";
import { Week } from "./pages/Week.js";
import { Welcome } from "./pages/Welcome.js";

function Tab({ to, icon, label, active, badge }: { to: string; icon: IconName; label: string; active: boolean; badge?: number }) {
  return (
    <a className={`tab ${active ? "on" : ""}`} href={to} aria-current={active ? "page" : undefined} data-testid={`nav-${label.toLowerCase()}`}>
      <span className="tab-icon">
        <Icon name={icon} size={24} />
        {badge ? <span className="badge" aria-label={`${badge} offen`}>{badge > 99 ? "99+" : badge}</span> : null}
      </span>
      <span>{label}</span>
    </a>
  );
}

function Banners() {
  const app = useApp();
  const items: ReactNode[] = [];
  if (app.updateReady)
    items.push(
      <div key="upd" className="status info" role="status">
        <span>Neue App-Version bereit.</span>
        <button className="btn small-btn" onClick={applyUpdate}>Jetzt aktualisieren</button>
      </div>,
    );
  if (app.conflicts.length > 0)
    items.push(
      <div key="conf" className="status warn" role="alert">
        <Icon name="warn" size={18} />
        <span>{app.conflicts.length === 1 ? "1 Konflikt" : `${app.conflicts.length} Konflikte`}: dasselbe Rezept liegt in zwei verschiedenen Fassungen vor.</span>
        <a className="btn small-btn" href={href("konflikte")}>Prüfen</a>
      </div>,
    );
  return items.length ? <div className="statuses">{items}</div> : null;
}

export function App() {
  const app = useApp();
  const route = useRoute();
  const [s0, s1, s2] = route.segments;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.path]);

  if (!app.ready) return <Splash />;
  if (app.error)
    return (
      <div className="splash">
        <h1>Die App kann nicht starten</h1>
        <p className="error-text" role="alert">{app.error}</p>
        <p className="muted">Mögliche Ursachen: Privates Surfen (Datenbank gesperrt), voller Speicher oder gesperrter Website-Speicher. Öffne die Seite in einem normalen Browser-Fenster oder installiere sie auf dem Home-Bildschirm.</p>
        <button className="btn primary" onClick={() => location.reload()}>Erneut versuchen</button>
      </div>
    );

  let page: ReactNode;
  let tab: "rezepte" | "einkauf" | "woche" | "neu" | "einstellungen" = "rezepte";
  const first = !getState().prefs.welcomeSeen && app.recipes.length === 0;

  switch (s0) {
    case undefined:
      page = first ? <Welcome /> : <RecipeList />;
      break;
    case "willkommen":
      page = <Welcome />;
      tab = "einstellungen";
      break;
    case "neu":
      page = <RecipeEdit id={null} />;
      tab = "neu";
      break;
    case "rezept":
      page = s1 ? (s2 === "bearbeiten" ? <RecipeEdit id={s1} /> : <RecipeView id={s1} />) : <RecipeList />;
      break;
    case "import":
      page = <ImportPage />;
      tab = "neu";
      break;
    case "einkauf":
      page = <Shopping />;
      tab = "einkauf";
      break;
    case "woche":
      page = <Week day={s1} />;
      tab = "woche";
      break;
    case "kategorien":
      page = <Categories />;
      tab = "einstellungen";
      break;
    case "abgleich":
      page = <FileSyncPage />;
      tab = "einstellungen";
      break;
    case "konflikte":
      page = <ConflictList />;
      tab = "einstellungen";
      break;
    case "konflikt":
      page = s1 ? <ConflictDetailPage id={s1} /> : <ConflictList />;
      tab = "einstellungen";
      break;
    case "einstellungen":
      page = <Settings />;
      tab = "einstellungen";
      break;
    default:
      page = <RecipeList />;
  }

  const open = app.shop.filter((i) => !i.checked).length;
  return (
    <div className="app">
      <a className="skip" href="#main-content" onClick={(e) => { e.preventDefault(); document.getElementById("main-content")?.focus(); }}>Zum Inhalt</a>
      <Banners />
      <main id="main-content" tabIndex={-1}>{page}</main>
      <nav className="tabbar" aria-label="Hauptnavigation">
        <div className="tabbar-in">
          <Tab to={href()} icon="book" label="Rezepte" active={tab === "rezepte"} />
          <Tab to={href("einkauf")} icon="cart" label="Einkauf" active={tab === "einkauf"} {...(open ? { badge: open } : {})} />
          <Tab to={href("woche")} icon="calendar" label="Woche" active={tab === "woche"} />
          <Tab to={href("import")} icon="plus" label="Neu" active={tab === "neu"} />
          <Tab to={href("einstellungen")} icon="sliders" label="Mehr" active={tab === "einstellungen"} />
        </div>
      </nav>
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}
