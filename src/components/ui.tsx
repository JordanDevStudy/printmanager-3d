'use client';
import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

/** Logo da marca. A cor vem do CSS (máscara), então acompanha o tema. */
export function Logo({ size = 36, className, tile = false }: { size?: number; className?: string; tile?: boolean }) {
  const glyph = (
    <span
      aria-hidden
      className={clsx('inline-block shrink-0 bg-gradient-to-br from-accent2 to-accent', !tile && className)}
      style={{
        width: tile ? size * 0.74 : size,
        height: tile ? size * 0.74 : size,
        WebkitMask: 'url(/brand/logo-mask.png) center / contain no-repeat',
        mask: 'url(/brand/logo-mask.png) center / contain no-repeat',
      }}
    />
  );
  if (!tile) return glyph;
  return (
    <span
      className={clsx('inline-flex shrink-0 items-center justify-center rounded-[28%] bg-[#11141c] shadow-lg shadow-accent/20 ring-1 ring-white/10', className)}
      style={{ width: size, height: size }}
    >
      {glyph}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        className={clsx(
          'card flex max-h-[92vh] w-full flex-col rounded-b-none shadow-2xl sm:rounded-2xl',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-base font-semibold">{title}</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="safe-bottom flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
  className,
}: {
  label: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={clsx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

export function NumInput({
  value,
  onChange,
  suffix,
  step = 'any',
  className,
  ...rest
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  suffix?: string;
  step?: string;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  useEffect(() => {
    const cur = text === '' ? null : Number(text.replace(',', '.'));
    if (cur !== value) setText(value === null || value === undefined ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className={clsx('relative', className)}>
      <input
        {...rest}
        inputMode="decimal"
        className={clsx('input', suffix && 'pr-12')}
        value={text}
        step={step}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          if (t.trim() === '') return onChange(null);
          const n = Number(t.replace(',', '.'));
          if (Number.isFinite(n)) onChange(n);
        }}
      />
      {suffix && (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted">{suffix}</span>
      )}
    </div>
  );
}

export function ColorDot({ hex, multi, size = 20 }: { hex?: string | null; multi?: string | null; size?: number }) {
  const colors = multi
    ? multi
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) => (c.startsWith('#') ? c : '#' + c))
    : [];
  const bg =
    colors.length > 1
      ? `conic-gradient(${colors.map((c, i) => `${c} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`).join(',')})`
      : hex
        ? hex.startsWith('#')
          ? hex
          : '#' + hex
        : 'transparent';
  return (
    <span
      className="inline-block shrink-0 rounded-full border border-black/20 shadow-inner dark:border-white/20"
      style={{ width: size, height: size, background: bg }}
    />
  );
}

export function Bar({ value, className, tone }: { value: number; className?: string; tone?: 'ok' | 'warn' | 'bad' | 'accent' | 'info' }) {
  const v = Math.max(0, Math.min(100, value));
  const t = tone ?? (v < 15 ? 'bad' : v < 35 ? 'warn' : 'ok');
  const color = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', accent: 'bg-accent', info: 'bg-info' }[t];
  return (
    <div className={clsx('h-2 w-full overflow-hidden rounded-full bg-card2', className)}>
      <div className={clsx('h-full rounded-full transition-all', color)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center justify-center border-dashed px-6 py-14 text-center">
      {icon && <div className="icon-tile mb-4 h-16 w-16 rounded-2xl bg-accent/10 text-accent [&_svg]:h-8 [&_svg]:w-8">{icon}</div>}
      <p className="text-lg font-bold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  icon,
  tone,
  glow,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: string;
  glow?: string;
}) {
  return (
    <div className="card relative overflow-hidden p-4 sm:p-5">
      <div className={clsx('pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-60 blur-2xl', glow ?? 'bg-accent/15')} />
      <div className="relative flex items-start justify-between gap-2">
        <span className="stat-label leading-snug">{label}</span>
        {icon && <span className={clsx('icon-tile h-9 w-9', tone ?? 'bg-accent/15 text-accent')}>{icon}</span>}
      </div>
      <div className="relative mt-2 text-2xl font-extrabold tracking-tight sm:text-[28px]">{value}</div>
      {sub && <div className="relative mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Ring({ value, size = 64, stroke = 7, tone = 'rgb(var(--info))', children }: { value: number; size?: number; stroke?: number; tone?: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--card2))" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
          style={{ transition: 'stroke-dashoffset .6s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-sm font-bold">{children}</div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl bg-card2 p-1">
      {items.map((i) => (
        <button key={i.value} className={value === i.value ? 'tab-active' : 'tab'} onClick={() => onChange(i.value)}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex justify-center py-16">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" />
    </div>
  );
}

// ---------- Toasts ----------
type Toast = { id: number; text: string; tone: 'ok' | 'bad' };
const ToastCtx = createContext<(text: string, tone?: 'ok' | 'bad') => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'bad' ? 6000 : 2800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={clsx(
              'pointer-events-auto rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg',
              t.tone === 'ok' ? 'bg-ok' : 'bg-bad',
            )}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
