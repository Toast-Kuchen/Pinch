import { describe, expect, it } from "vitest";
import { StepTimeout, autoRetryOnce, formatProbe, hasAutoRetried, warmUpIndexedDb, withTimeout } from "../src/lib/startup.js";

describe("withTimeout", () => {
  it("liefert das Ergebnis, wenn rechtzeitig fertig", async () => {
    await expect(withTimeout(Promise.resolve(42), 200, "Test")).resolves.toBe(42);
  });

  it("reicht Fehler der Anfrage unverändert weiter", async () => {
    await expect(withTimeout(Promise.reject(new Error("kaputt")), 200, "Test")).rejects.toThrow("kaputt");
  });

  it("bricht ein Warten ohne Antwort mit StepTimeout ab", async () => {
    const never = new Promise<number>(() => {});
    const err = await withTimeout(never, 20, "Datenbank öffnen").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StepTimeout);
    expect((err as StepTimeout).step).toBe("Datenbank öffnen");
    expect((err as StepTimeout).message).toContain("Datenbank öffnen");
  });
});

describe("Start ohne Browser-Umgebung", () => {
  it("Aufwärmen ohne IndexedDB tut nichts und wirft nicht", async () => {
    await expect(warmUpIndexedDb(20)).resolves.toBeUndefined();
  });

  it("automatischer Neustart ist ohne Sitzungsspeicher abgeschaltet", () => {
    expect(hasAutoRetried()).toBe(false);
    expect(autoRetryOnce()).toBe(false);
  });
});

describe("formatProbe", () => {
  it("beschreibt die drei Zustände", () => {
    expect(formatProbe({ name: "A", status: "ok", ms: 12 })).toBe("A: ok (12 ms)");
    expect(formatProbe({ name: "B", status: "hängt", ms: 5000 })).toBe("B: antwortet nicht (> 5 s)");
    expect(formatProbe({ name: "C", status: "fehler", ms: 3, detail: "UnknownError: x" })).toBe("C: Fehler: UnknownError: x");
  });
});
