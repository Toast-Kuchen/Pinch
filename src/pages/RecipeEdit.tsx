import { emptyRecipe } from "@rezept/shared";
import { useMemo } from "react";
import { Empty, Header } from "../components/index.js";
import { getDeviceInfo, useApp } from "../db/store.js";
import { href, navigate } from "../lib/router.js";
import { RecipeForm } from "./RecipeForm.js";

export function RecipeEdit({ id }: { id: string | null }) {
  const app = useApp();
  const existing = id ? app.recipes.find((r) => r._id === id) : undefined;
  const blank = useMemo(() => emptyRecipe(getDeviceInfo().id), []);
  if (id && !existing) {
    return (
      <div className="page">
        <Header title="Bearbeiten" back={href()} />
        <Empty icon="search" title="Rezept nicht gefunden"><a className="btn" href={href()}>Zur Übersicht</a></Empty>
      </div>
    );
  }
  return (
    <div className="page">
      <Header title={id ? "Rezept bearbeiten" : "Neues Rezept"} back={id ? href("rezept", id) : href("import")} />
      <RecipeForm
        key={id ?? "new"}
        initial={existing ?? blank}
        isNew={!id}
        draftKey={id ?? "new"}
        onSaved={(r) => navigate(`/rezept/${encodeURIComponent(r._id)}`, { replace: true })}
        onCancel={() => navigate(id ? `/rezept/${encodeURIComponent(id)}` : "/import", { replace: true })}
      />
    </div>
  );
}
