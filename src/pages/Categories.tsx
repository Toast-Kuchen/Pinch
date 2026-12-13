import { useState } from "react";
import { actions } from "../db/actions.js";
import { useApp } from "../db/store.js";
import { Empty, Header, IconButton, Sheet, confirmDialog, toast } from "../components/index.js";
import { href } from "../lib/router.js";

export function Categories() {
  const app = useApp();
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);

  const remove = async (id: string, n: string, count: number) => {
    const ok = await confirmDialog(count ? `Die Kategorie „${n}“ wird von ${count} ${count === 1 ? "Rezept" : "Rezepten"} entfernt. Die Rezepte selbst bleiben erhalten.` : `Kategorie „${n}“ löschen?`, { title: "Kategorie löschen?", confirmLabel: "Löschen", danger: true });
    if (ok) await actions.deleteCategory(id);
  };

  return (
    <div className="page">
      <Header title="Alte Kategorien" back={href("einstellungen")} />
      <p className="muted small" data-testid="old-categories-info">
        Diese Kategorien stammen aus früheren Versionen. Sie bleiben erhalten. Heißt eine so wie ein Schlagwort (z. B. „Dessert“ oder „Suppe“), gilt sie weiter als dieses Schlagwort; alle anderen („Süß“, „Deftig“ …) sind keine Schlagworte mehr und nur noch über die Suche zu finden. Neue Kategorien lassen sich nicht mehr anlegen: Pinch vergibt Schlagworte selbst. Was du nicht mehr brauchst, kannst du hier löschen; die Rezepte bleiben dabei erhalten.
      </p>
      {app.categories.length === 0 ? (
        <Empty icon="tag" title="Keine alten Kategorien mehr"><p className="muted">Schlagworte vergibt Pinch selbst, hier gibt es nichts zu pflegen.</p></Empty>
      ) : (
        <ul className="plain-list">
          {app.categories.map((c) => {
            const count = app.recipes.filter((r) => r.categoryIds.includes(c._id)).length;
            return (
              <li key={c._id} className="list-row">
                <span className="grow"><strong>{c.name}</strong> <span className="muted small">{count} {count === 1 ? "Rezept" : "Rezepte"}</span></span>
                <IconButton icon="edit" label={`${c.name} umbenennen`} size={18} onClick={() => setEdit({ id: c._id, name: c.name })} />
                <IconButton icon="trash" label={`${c.name} löschen`} size={18} onClick={() => void remove(c._id, c.name, count)} />
              </li>
            );
          })}
        </ul>
      )}
      {edit && (
        <Sheet title="Kategorie umbenennen" onClose={() => setEdit(null)}>
          <div className="field"><label htmlFor="cat-n">Name</label><input id="cat-n" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></div>
          <div className="row end"><button className="btn primary" onClick={async () => { try { await actions.renameCategory(edit.id, edit.name); setEdit(null); } catch (e) { toast((e as Error).message, "error"); } }}>Speichern</button></div>
        </Sheet>
      )}
    </div>
  );
}
