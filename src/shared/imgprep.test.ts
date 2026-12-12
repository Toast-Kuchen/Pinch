// Bildaufbereitung (imgprep.ts): alles mit erfundenen, künstlich erzeugten Bildern.
import { describe, expect, it } from "vitest";
import * as P from "./imgprep.js";

/** Künstliche „Textseite“: waagerechte Zeilen aus kurzen Wortblöcken, schwarz (1) auf weiß (0), um φ Grad im Uhrzeigersinn gedreht. */
function page(w = 600, h = 800, phi = 0): Uint8Array {
  const src = (x: number, y: number): number => {
    if (x < 50 || x > 550 || y < 50 || y > 750) return 0;
    const row = Math.floor((y - 60) / 40);
    const ly = (y - 60) % 40;
    if (row < 0 || ly < 0 || ly >= 9) return 0;
    return (x - 50) % 42 < 32 ? 1 : 0;
  };
  const r = (phi * Math.PI) / 180;
  const s = Math.sin(r);
  const c = Math.cos(r);
  const cx = w / 2;
  const cy = h / 2;
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xs = Math.round(cx + (x - cx) * c + (y - cy) * s);
      const ys = Math.round(cy - (x - cx) * s + (y - cy) * c);
      m[y * w + x] = src(xs, ys);
    }
  }
  return m;
}

const transpose = (m: Uint8Array, w: number, h: number): Uint8Array => {
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = m[y * w + x]!;
  return o;
};

describe("Bildaufbereitung", () => {
  it("toGray: Weiß 255, Schwarz 0, Rot dunkler als Grün", () => {
    const g = P.toGray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255], 4, 1);
    expect(g[0]).toBe(255);
    expect(g[1]).toBe(0);
    expect(g[2]! < g[3]! && g[2]! > 0).toBe(true);
  });

  it("downscale: Mittelwert, Größe und unverändert bei kleinem Bild", () => {
    const g = new Uint8Array(400 * 200).fill(100);
    const d = P.downscale(g, 400, 200, 100);
    expect([d.w, d.h]).toEqual([100, 50]);
    expect(d.g.every((v) => v === 100)).toBe(true);
    expect(P.downscale(g, 400, 200, 1000).g).toBe(g);
  });

  it("stretch: flaues Bild bekommt vollen Kontrast, einfarbiges bleibt", () => {
    const g = new Uint8Array(1000);
    for (let i = 0; i < 1000; i++) g[i] = 100 + (i % 51);
    P.stretch(g);
    expect(Math.min(...g)).toBeLessThanOrEqual(2);
    expect(Math.max(...g)).toBeGreaterThanOrEqual(253);
    const f = new Uint8Array(100).fill(128);
    P.stretch(f);
    expect(f.every((v) => v === 128)).toBe(true);
  });

  it("flatten: Helligkeitsverlauf wird ausgeglichen, Schrift bleibt dunkel", () => {
    const w = 300;
    const h = 200;
    const g = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = Math.round(110 + (140 * x) / w);
    for (let k = 0; k < 6; k++) for (let y = 30 + k * 25; y < 38 + k * 25; y++) for (let x = 40; x < 260; x++) if (x % 12 < 8) g[y * w + x] = Math.round(g[y * w + x]! * 0.25);
    const vor = [g[100 * w + 5]!, g[100 * w + 295]!];
    P.flatten(g, w, h);
    expect(vor[1]! - vor[0]!).toBeGreaterThan(100);
    expect(g[10 * w + 10]!).toBeGreaterThan(205);
    expect(g[10 * w + 290]!).toBeGreaterThan(205);
    expect(g[34 * w + 42]!).toBeLessThan(110);
  });

  it("sharpen und sharpness: unscharfe Kanten werden schärfer, das Schärfemaß unterscheidet", () => {
    const w = 200;
    const h = 200;
    const s = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s[y * w + x] = ((x >> 3) + (y >> 3)) % 2 ? 30 : 225;
    const b = new Uint8Array(s.length);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        let q = 0;
        for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) q += s[Math.min(h - 1, Math.max(0, y + j)) * w + Math.min(w - 1, Math.max(0, x + i))]!;
        b[y * w + x] = q / 25;
      }
    }
    expect(P.sharpness(s, w, h)).toBeGreaterThan(P.sharpness(b, w, h) * 2);
    const sh = P.sharpen(b, w, h, 0.8);
    expect(P.sharpness(sh, w, h)).toBeGreaterThan(P.sharpness(b, w, h));
  });

  it("otsu und ink: trennt dunkle Schrift, kehrt hellen Text auf dunklem Grund um", () => {
    const g = new Uint8Array(1000).fill(230);
    for (let i = 0; i < 100; i++) g[i] = 20;
    const t = P.otsu(g);
    expect(t >= 20 && t < 230).toBe(true);
    expect(P.ink(g, 100, 10).reduce((a, b) => a + b, 0)).toBe(100);
    const inv = g.map((v) => 255 - v);
    expect(P.ink(inv, 100, 10).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("skewAngle: erkennt die Neigung der Zeilen mit Vorzeichen", () => {
    for (const phi of [0, -4, 1.5, 3.2, 8]) expect(Math.abs(P.skewAngle(page(600, 800, phi), 600, 800) - phi), `φ=${phi}`).toBeLessThanOrEqual(0.35);
    expect(P.skewAngle(new Uint8Array(1000), 50, 20)).toBe(0);
  });

  it("lineRatio: aufrechte Seite über 1, um 90° gedrehte darunter", () => {
    const up = page();
    const side = transpose(up, 600, 800);
    expect(P.lineRatio(up, 600, 800)).toBeGreaterThan(1.5);
    expect(P.lineRatio(side, 800, 600)).toBeLessThan(0.7);
  });

  it("inkBox: Schrift-Rechteck mit Rand, Ausreißer zählen nicht", () => {
    const w = 200;
    const h = 100;
    const m = new Uint8Array(w * h);
    for (let y = 30; y < 60; y++) for (let x = 50; x < 150; x++) m[y * w + x] = 1;
    m[2 * w + 2] = 1;
    const b = P.inkBox(m, w, h, 0.02)!;
    expect(Math.abs(b.x - (0.25 - 0.02))).toBeLessThan(0.02);
    expect(Math.abs(b.w - (0.5 + 0.04))).toBeLessThan(0.03);
    expect(b.y).toBeGreaterThan(0.2);
    expect(b.h).toBeLessThan(0.5);
    expect(P.inkBox(new Uint8Array(w * h), w, h)).toBeNull();
  });

  it("fixRect, dragRect, rectPx: bleiben im Bild und über der Mindestgröße", () => {
    const r = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
    expect(P.dragRect(r, "move", 0.9, -0.9)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
    const se = P.dragRect(r, "se", 0.9, 0.9);
    expect(Math.abs(se.w - 0.8)).toBeLessThan(1e-9);
    expect(Math.abs(se.h - 0.8)).toBeLessThan(1e-9);
    expect(se.x).toBe(0.2);
    const nw = P.dragRect(r, "nw", 0.9, 0.9);
    expect(nw.w).toBeGreaterThanOrEqual(0.0799);
    expect(nw.x + nw.w).toBeLessThanOrEqual(0.7001);
    const w = P.dragRect(r, "w", -0.5, 0);
    expect(w.x).toBe(0);
    expect(Math.abs(w.w - 0.7)).toBeLessThan(1e-9);
    expect(P.fixRect({ x: -1, y: 0.9, w: 3, h: 0.01 })).toEqual({ x: 0, y: 0.9, w: 1, h: 0.08 });
    expect(P.rectPx({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, 400, 200)).toEqual({ x: 100, y: 100, w: 200, h: 100 });
    expect(P.rectPx({ x: 0.99, y: 0, w: 0.5, h: 1 }, 100, 100)).toEqual({ x: 99, y: 0, w: 1, h: 100 });
  });

  it("turnRect: 90° im Uhrzeigersinn, viermal ergibt das Original, Rückwärtsdrehen", () => {
    const r = { x: 0, y: 0, w: 0.5, h: 0.25 };
    expect(P.turnRect(r, 1)).toEqual({ x: 0.75, y: 0, w: 0.25, h: 0.5 });
    expect(P.turnRect(P.turnRect(P.turnRect(P.turnRect(r, 1), 1), 1), 1)).toEqual(r);
    expect(P.turnRect(P.turnRect(r, 1), 3)).toEqual(r);
  });
});
