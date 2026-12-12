/** Fortschrittsfenster mit Abbrechen (für das Lesen von Fotos und PDFs, das einige Sekunden dauern kann). */
export function BusyDialog({ title, text, fraction, onCancel }: { title: string; text: string; fraction: number; onCancel: () => void }) {
  return (
    <div className="overlay" role="presentation">
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} data-testid="busy">
        <h2>{title}</h2>
        <p className="muted" role="status" data-testid="busy-text">{text}</p>
        <progress className="busy-bar" max={1} value={Math.max(0, Math.min(1, fraction))} aria-label="Fortschritt" />
        <div className="row end">
          <button type="button" className="btn" onClick={onCancel} data-testid="busy-cancel">Abbrechen</button>
        </div>
      </div>
    </div>
  );
}
