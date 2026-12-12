import { useCallback, useEffect, useRef, useState } from "react";
import { dragRect, turnRect, type Rect } from "@rezept/shared";
import { analyze, render, type Source } from "../lib/ocr.js";
import { Icon } from "./Icon.js";

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

export interface CropResult {
  /** Drehung in 90°-Schritten im Uhrzeigersinn */
  k: number;
  /** Ausschnitt in Bruchteilen des gedrehten Bildes; null = ganzes Bild */
  crop: Rect | null;
}

/**
 * Fenster zum Drehen und Zuschneiden eines Fotos vor dem Lesen. Der Rahmen wird mit dem Finger oder der Maus gezogen (Zeigerereignisse).
 * Was außerhalb liegt, wird nicht gelesen. Die Rechenlogik steckt in @rezept/shared (imgprep).
 */
export function CropSheet({ src, onDone }: { src: Source; onDone: (r: CropResult | null) => void }) {
  const [k, setK] = useState(0);
  const [rect, setRect] = useState<Rect>(FULL);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: string; x: number; y: number; r: Rect } | null>(null);

  // Vorschau neu zeichnen, wenn gedreht wurde
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const view = render(src, { k, max: 1100 });
    c.width = view.width;
    c.height = view.height;
    c.getContext("2d")!.drawImage(view, 0, 0);
    view.width = view.height = 0;
  }, [src, k]);

  const rotate = useCallback((n: 1 | -1) => {
    setK((v) => (v + n + 4) % 4);
    setRect((r) => turnRect(r, n < 0 ? 3 : 1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDone(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone]);

  const down = (e: React.PointerEvent) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-h]");
    if (!h || !wrap.current) return;
    e.preventDefault();
    wrap.current.setPointerCapture(e.pointerId);
    drag.current = { mode: h.dataset.h!, x: e.clientX, y: e.clientY, r: { ...rect } };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !wrap.current) return;
    const q = wrap.current.getBoundingClientRect();
    setRect(dragRect(d.r, d.mode, (e.clientX - d.x) / q.width, (e.clientY - d.y) / q.height));
  };
  const up = () => {
    drag.current = null;
  };

  const auto = () => setRect(analyze(src, k).box || FULL);
  const ok = () => onDone({ k, crop: rect.w > 0.97 && rect.h > 0.97 ? null : rect });

  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="overlay" role="presentation">
      <div className="dialog crop-dialog" role="dialog" aria-modal="true" aria-label="Foto zuschneiden" data-testid="crop-sheet">
        <h2>Foto zuschneiden</h2>
        <div className="crw" ref={wrap} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <canvas ref={canvas} aria-label="Vorschau des Fotos" />
          <div className="crb" data-h="move" style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }} data-testid="crop-box">
            {HANDLES.map((h) => <i key={h} data-h={h} className={`crh crh-${h}`} />)}
          </div>
        </div>
        <p className="muted small">Ziehe den Rahmen auf das Rezept. Was außerhalb liegt, wird nicht gelesen. Gelesen wird besser, wenn das Foto gerade und scharf ist.</p>
        <div className="crop-tools">
          <button type="button" className="btn small-btn" onClick={() => rotate(-1)} data-testid="crop-left"><Icon name="rotl" size={20} /> Links drehen</button>
          <button type="button" className="btn small-btn" onClick={() => rotate(1)} data-testid="crop-right"><Icon name="rotr" size={20} /> Rechts drehen</button>
          <button type="button" className="btn small-btn" onClick={auto} data-testid="crop-auto"><Icon name="wand" size={20} /> Automatisch</button>
          <button type="button" className="btn small-btn" onClick={() => setRect(FULL)} data-testid="crop-all"><Icon name="full" size={20} /> Ganzes Bild</button>
        </div>
        <div className="row end crop-foot">
          <button type="button" className="btn" onClick={() => onDone(null)} data-testid="crop-cancel">Abbrechen</button>
          <button type="button" className="btn primary" onClick={ok} data-testid="crop-ok"><Icon name="text" size={20} /> Lesen</button>
        </div>
      </div>
    </div>
  );
}
