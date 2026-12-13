import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Ein <button> ohne type ist in einem <form> ein Absende-Knopf. Im Rezeptformular hat das die Knöpfe
 * „Nach oben“, „Nach unten“ und „…“ unbemerkt zu „Speichern und schließen“ gemacht (bis 2.6.0).
 * Dieser Test sorgt dafür, dass das nicht wiederkommt: Wer ein Formular erreichen kann, setzt type="button"
 * (nur der Speichern-Knopf ist type="submit").
 */

/** Zeilennummern aller <button>-Tags ohne type. Klammern { … } und Anführungszeichen in Attributen werden übersprungen,
 *  damit „=>“ in onClick das Tag nicht vorzeitig beendet; Tags dürfen über mehrere Zeilen gehen. */
export function untypedButtons(src: string): number[] {
  const lines: number[] = [];
  for (const m of src.matchAll(/<button(?=[\s>])/g)) {
    let depth = 0;
    let quote: string | null = null;
    let i = (m.index ?? 0) + "<button".length;
    for (; i < src.length; i++) {
      const c = src[i] as string;
      if (quote) {
        if (c === quote) quote = null;
      } else if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    const tag = src.slice(m.index, i + 1);
    if (!/\btype\s*=/.test(tag)) lines.push(src.slice(0, m.index).split("\n").length);
  }
  return lines;
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".tsx") ? [p] : [];
  });

describe("Knöpfe ohne type", () => {
  it("der Scanner findet Knöpfe ohne type, auch mehrzeilig und mit Pfeilfunktion", () => {
    const sample = [
      `<button type="button" onClick={() => go()}>mit</button>`, // 1
      `<button className="a"`, // 2
      `  onClick={() => go()}>ohne</button>`, // 3
      `<button onClick={() => go()} type="submit">mit</button>`, // 4
      `<button className={\`x \${a ? "b" : "c"}\`} onClick={() => go()}>ohne</button>`, // 5
      `<IconButton icon="up" />`, // kein <button
    ].join("\n");
    expect(untypedButtons(sample)).toEqual([2, 5]);
  });

  it("in gemeinsamen Komponenten und in Dateien mit <form> hat jeder <button> ein type", () => {
    const src = join(process.cwd(), "src");
    const files = walk(src).filter((f) => f.includes(`${join("src", "components")}`) || /<form[\s>]/.test(readFileSync(f, "utf8")) || f.endsWith("ImagePicker.tsx"));
    expect(files.length).toBeGreaterThanOrEqual(4);
    const missing = files.flatMap((f) => untypedButtons(readFileSync(f, "utf8")).map((line) => `${f.slice(src.length + 1)}:${line}`));
    expect(missing).toEqual([]);
  });
});
