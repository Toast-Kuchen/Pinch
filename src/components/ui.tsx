import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon.js";
import { imageUrl, useImageUrl } from "../lib/images.js";
import { placeholderHue, placeholderLetter } from "../lib/placeholder.js";

// ---------------- Toasts ----------------

interface ToastItem {
  id: number;
  text: string;
  kind: "info" | "ok" | "error";
}
let toasts: ToastItem[] = [];
let toastId = 1;
const toastListeners = new Set<() => void>();
const emitToasts = () => toastListeners.forEach((l) => l());

export function toast(text: string, kind: ToastItem["kind"] = "info"): void {
  const id = toastId++;
  // gleiche Meldung nicht doppelt zeigen, höchstens drei gleichzeitig (sonst verdecken sie die Bedienelemente)
  toasts = [...toasts.filter((t) => t.text !== text), { id, text, kind }].slice(-3);
  emitToasts();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emitToasts();
  }, kind === "error" ? 7000 : 3500);
}

export function ToastHost() {
  const list = useSyncExternalStore(
    (l) => (toastListeners.add(l), () => toastListeners.delete(l)),
    () => toasts,
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

// ---------------- Bestätigungsdialog (statt window.confirm) ----------------

interface ConfirmReq {
  message: string;
  title?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (v: boolean) => void;
}
let confirmReq: ConfirmReq | null = null;
const confirmListeners = new Set<() => void>();

export function confirmDialog(message: string, opts: { title?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    confirmReq = { message, title: opts.title, confirmLabel: opts.confirmLabel ?? "OK", cancelLabel: opts.cancelLabel ?? "Abbrechen", danger: !!opts.danger, resolve };
    confirmListeners.forEach((l) => l());
  });
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    (l) => (confirmListeners.add(l), () => confirmListeners.delete(l)),
    () => confirmReq,
  );
  if (!req) return null;
  const close = (v: boolean) => {
    confirmReq = null;
    confirmListeners.forEach((l) => l());
    req.resolve(v);
  };
  return (
    <div className="overlay" role="presentation" onClick={() => close(false)}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="dlg-title">{req.title ?? "Bitte bestätigen"}</h2>
        <p className="pre">{req.message}</p>
        <div className="row end">
          <button type="button" className="btn" onClick={() => close(false)}>
            {req.cancelLabel}
          </button>
          <button type="button" className={`btn ${req.danger ? "danger" : "primary"}`} onClick={() => close(true)} autoFocus>
            {req.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Allgemeine Bausteine ----------------

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay sheet-wrap" role="presentation" onClick={onClose}>
      <div className={`sheet ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onSubmit={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Schließen">
            <Icon name="x" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/**
 * `menu`: das aufklappbare Menü („…“). Es gehört **in** den Kopf: Der Kopf klebt beim Scrollen oben (sticky),
 * und nur ein Menü darin wandert mit. Als Geschwister hinter dem Kopf blieb es am Seitenanfang stehen und lag
 * bei einer gescrollten Seite außerhalb des Bildschirms (Menü „tat nichts“, Woche-Seite 18.12.2026).
 */
export function Header({ title, back, actions, sub, menu }: { title: ReactNode; back?: string | (() => void); actions?: ReactNode; sub?: ReactNode; menu?: ReactNode }) {
  return (
    <header className="page-head">
      {back !== undefined &&
        (typeof back === "string" ? (
          <a className="icon-btn" href={back} aria-label="Zurück">
            <Icon name="left" />
          </a>
        ) : (
          <button type="button" className="icon-btn" onClick={back} aria-label="Zurück">
            <Icon name="left" />
          </button>
        ))}
      <div className="grow">
        <h1>{title}</h1>
        {sub && <div className="muted small">{sub}</div>}
      </div>
      {actions}
      {menu}
    </header>
  );
}

export function IconButton({ icon, label, onClick, active, disabled, size }: { icon: IconName; label: string; onClick?: () => void; active?: boolean; disabled?: boolean; size?: number }) {
  return (
    // type="button": Ein Knopf ohne Typ ist in einem <form> ein Absende-Knopf und würde das Rezept speichern.
    <button type="button" className={`icon-btn ${active ? "active" : ""}`} onClick={onClick} aria-label={label} title={label} disabled={disabled} aria-pressed={active}>
      <Icon name={icon} size={size} fill={active && icon === "heart"} />
    </button>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={40} />
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** Lokales Bild (aus der Datenbank) – lädt erst, wenn sichtbar genug, zeigt sonst einen Platzhalter. */
export function Img({ id, which = "thumb", rev, alt = "", className }: { id: string | null | undefined; which?: "file" | "thumb"; rev?: string; alt?: string; className?: string }) {
  const url = useImageUrl(id, which, rev);
  if (!id || !url) return <div className={`img-ph ${className ?? ""}`} aria-hidden="true"><Icon name="image" size={28} /></div>;
  return <img className={className} src={url} alt={alt} loading="lazy" decoding="async" />;
}

/**
 * Bild eines Rezepts. Hat das Rezept noch kein Foto, erscheint ein Standardbild (Farbe und Anfangsbuchstabe
 * aus dem Rezeptnamen), damit jedes Rezept ein Bild zeigt.
 */
export function RecipeCover({ title, id, which = "thumb", rev, className }: { title: string; id: string | null | undefined; which?: "file" | "thumb"; rev?: string; className?: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined); // undefined = lädt noch
  useEffect(() => {
    let alive = true;
    setUrl(undefined);
    if (id) void imageUrl(id, which, rev).then((u) => alive && setUrl(u)).catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [id, which, rev]);
  if (id && url) return <img className={className} src={url} alt="" loading="lazy" decoding="async" />;
  if (id && url === undefined) return <div className={`img-ph ${className ?? ""}`} aria-hidden="true" />;
  return (
    <div className={`recipe-ph ${className ?? ""}`} style={{ "--ph-h": placeholderHue(title) } as CSSProperties} aria-hidden="true" data-testid="recipe-placeholder">
      <span>{placeholderLetter(title)}</span>
    </div>
  );
}

export function Chip({ children, active, onClick, onRemove, testId }: { children: ReactNode; active?: boolean; onClick?: () => void; onRemove?: () => void; testId?: string }) {
  return (
    <span className={`chip ${active ? "active" : ""}`} data-testid={testId}>
      <button type="button" className="chip-main" onClick={onClick} aria-pressed={onClick ? !!active : undefined}>
        {children}
      </button>
      {onRemove && (
        <button type="button" className="chip-x" onClick={onRemove} aria-label="Entfernen">
          <Icon name="x" size={14} />
        </button>
      )}
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner-row" role="status">
      <span className="spinner" aria-hidden="true" />
      {label && <span>{label}</span>}
    </div>
  );
}

/** Zahlen-Stepper für Portionen. */
export function Stepper({ value, onChange, min = 1, max = 99, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="icon-btn" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Eine Portion weniger">
        <Icon name="minus" />
      </button>
      <span className="stepper-val" aria-live="polite">{value}</span>
      <button type="button" className="icon-btn" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Eine Portion mehr">
        <Icon name="plus" />
      </button>
    </div>
  );
}

export function useDebounced<T>(v: T, ms = 150): T {
  const [x, setX] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setX(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return x;
}

export function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}
