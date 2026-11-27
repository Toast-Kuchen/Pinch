import { useState } from "react";
import { actions } from "../db/actions.js";
import { useApp } from "../db/store.js";
import { Empty, Header, Icon, IconButton, Sheet, confirmDialog, toast } from "../components/index.js";
import { href } from "../lib/router.js";

export function Categories() {
  const app = useApp();
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    try {
      await actions.addCategory(name);
      setName("");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const remove = async (id: string, n: string, count: number) => {
    const ok = await confirmDialog(count ? `Die Kategorie „${n}“ wird von ${count} ${count === 1 ? "Rezept" : "Rezepten"} entfernt. Die Rezepte selbst bleiben erhalten.` : `Kategorie „${n}“ löschen?`, { title: "Kategorie löschen?", confirmLabel: "Löschen", danger: true });
    if (ok) await actions.deleteCategory(id);
  };

  return (
    <div className="page">
      <Header title="Kategorien" back={href("einstellungen")} />
      <form className="row add-row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input className="grow" aria-label="Neue Kategorie" placeholder="Neue Kategorie, z. B. Suppen" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" type="submit"><Icon name="plus" size={18} /> Anlegen</button>
      </form>
      {app.categories.length === 0 ? (
        <Empty icon="tag" title="Noch keine Kategorien"><p className="muted">Kategorien helfen beim Filtern der Rezeptliste.</p></Empty>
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
