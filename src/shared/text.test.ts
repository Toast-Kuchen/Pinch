import { describe, expect, it } from "vitest";
import { linkLabel } from "./text.js";

describe("linkLabel", () => {
  it("zeigt nur den Domainnamen ohne www und Pfad", () => {
    expect(linkLabel("https://www.beispielblog.de/rezepte/brot/id=621f4b8ebc8f7e40a2857f93")).toBe("beispielblog.de");
    expect(linkLabel("http://rezepte.example.org/a?b=c#d")).toBe("rezepte.example.org");
  });
  it("lässt Ungültiges unverändert", () => {
    expect(linkLabel("kein link")).toBe("kein link");
    expect(linkLabel("  ")).toBe("");
  });
});
