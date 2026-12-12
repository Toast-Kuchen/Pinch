import { describe, expect, it } from "vitest";
import { ancestryOf, classify, leafFromDoc, pickWinner, type Leaf } from "./syncplan.js";

/** Kurzschreibweise: Kette von der ältesten zur neuesten Revision, z. B. chain("a","b","c") = 3-c, 2-b, 1-a */
function leaf(chain: string[], deleted = false): Leaf {
  const ancestry = chain.map((h, i) => `${i + 1}-${h}`).reverse();
  return { rev: ancestry[0] as string, deleted, ancestry };
}

describe("ancestryOf / leafFromDoc", () => {
  it("liest die Kette aus _revisions (neueste zuerst)", () => {
    expect(ancestryOf("3-c", { start: 3, ids: ["c", "b", "a"] })).toEqual(["3-c", "2-b", "1-a"]);
  });
  it("ohne Verlauf nur die Revision selbst", () => {
    expect(ancestryOf("2-x")).toEqual(["2-x"]);
    expect(leafFromDoc({ _rev: "2-x", _deleted: true })).toEqual({ rev: "2-x", deleted: true, ancestry: ["2-x"] });
  });
});

describe("pickWinner", () => {
  it("lebende vor gelöschten, dann längere Kette, dann höhere Prüfsumme", () => {
    const live = leaf(["a", "b"]);
    const deletedLonger = leaf(["a", "b", "c"], true);
    expect(pickWinner([deletedLonger, live])).toBe(live);
    const longer = leaf(["a", "b", "c"]);
    expect(pickWinner([live, longer])).toBe(longer);
    const x = leaf(["a", "x"]);
    const y = leaf(["a", "y"]);
    expect(pickWinner([x, y])).toBe(y);
    expect(pickWinner([])).toBeUndefined();
  });
});

describe("classify: was passiert beim Einlesen", () => {
  it("fehlt hier -> ergänzen", () => {
    const r = classify([], [leaf(["a"])]);
    expect(r.action).toBe("add");
    expect(r.newLeaves).toHaveLength(1);
  });

  it("in der Datei gelöscht, hier nie vorhanden -> nichts", () => {
    expect(classify([], [leaf(["a", "b"], true)]).action).toBe("unchanged");
  });

  it("gleicher Stand -> nichts", () => {
    expect(classify([leaf(["a", "b"])], [leaf(["a", "b"])]).action).toBe("unchanged");
  });

  it("Datei ist älter (hier schon weiter) -> nichts", () => {
    expect(classify([leaf(["a", "b", "c"])], [leaf(["a", "b"])]).action).toBe("unchanged");
  });

  it("Datei ist Fortsetzung der lokalen Fassung -> aktualisieren", () => {
    const r = classify([leaf(["a", "b"])], [leaf(["a", "b", "c", "d"])]);
    expect(r.action).toBe("update");
    expect(r.newLeaves.map((l) => l.rev)).toEqual(["4-d"]);
  });

  it("beide unabhängig geändert -> Konflikt", () => {
    const r = classify([leaf(["a", "b1"])], [leaf(["a", "b2"])]);
    expect(r.action).toBe("conflict");
    expect(r.uncovered.map((l) => l.rev)).toEqual(["2-b1"]);
  });

  it("in der Datei gelöscht und hier seither unverändert -> nachfragen (delete)", () => {
    const r = classify([leaf(["a", "b"])], [leaf(["a", "b", "c"], true)]);
    expect(r.action).toBe("delete");
  });

  it("in der Datei gelöscht, hier aber danach geändert -> bleibt erhalten", () => {
    const r = classify([leaf(["a", "b", "c"])], [leaf(["a", "b", "x"], true)]);
    expect(r.action).toBe("unchanged");
    expect(r.note).toBe("kept-edited");
  });

  it("beide gelöscht -> nichts", () => {
    const r = classify([leaf(["a", "b"], true)], [leaf(["a", "b"], true)]);
    expect(r.action).toBe("unchanged");
  });

  it("hier gelöscht, Datei kennt nur die ältere Fassung -> bleibt gelöscht", () => {
    expect(classify([leaf(["a", "b", "c"], true)], [leaf(["a", "b"])]).action).toBe("unchanged");
  });

  it("hier gelöscht, in der Datei danach weiter bearbeitet -> wiederherstellen (nachfragen)", () => {
    expect(classify([leaf(["a", "b"], true)], [leaf(["a", "x", "y"])]).action).toBe("restore");
  });

  it("Konfliktauflösung auf dem anderen Gerät kommt ohne neuen Konflikt an", () => {
    // Gemeinsam a. Hier: a-b1. Dort: a-b2, aufgelöst zu 3-r; die Version b1 wurde dort abgeschlossen (gelöscht).
    const here = [leaf(["a", "b1"])];
    const file = [leaf(["a", "b2", "r"]), leaf(["a", "b1", "closed"], true)];
    const r = classify(here, file);
    expect(r.action).toBe("update");
    expect(r.newLeaves.map((l) => l.rev).sort()).toEqual(["3-closed", "3-r"].sort());
  });

  it("zwei lebende Versionen in der Datei -> Konflikt", () => {
    const r = classify([leaf(["a"])], [leaf(["a", "x"]), leaf(["a", "y"])]);
    expect(r.action).toBe("conflict");
  });

  it("nur abgeschlossene Zweige neu, lokale Änderung unbekannt -> kein Konflikt", () => {
    // Datei kennt unsere Fassung nicht, bringt aber nur einen gelöschten Zweig und eine hier bekannte lebende Version mit
    const here = [leaf(["a", "b"]), leaf(["a", "z"])];
    const file = [leaf(["a", "b"]), leaf(["a", "q"], true)];
    expect(classify(here, file).action).toBe("update");
  });
});
