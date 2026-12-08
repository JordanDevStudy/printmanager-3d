let currentCurrency = 'BRL';
export function setCurrency(c: string) {
  currentCurrency = c || 'BRL';
}

export function money(v: number | null | undefined, currency = currentCurrency) {
  const n = Number(v ?? 0);
  try {
    return n.toLocaleString('pt-BR', { style: 'currency', currency });
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

export function num(v: number | null | undefined, digits = 0) {
  return Number(v ?? 0).toLocaleString('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function grams(g: number | null | undefined) {
  const n = Number(g ?? 0);
  if (Math.abs(n) >= 1000) return `${num(n / 1000, 2)} kg`;
  return `${num(n, 0)} g`;
}

export function pct(v: number | null | undefined, digits = 0) {
  return `${num(v, digits)}%`;
}

export function date(d: string | null | undefined) {
  if (!d) return '—';
  const dt = d.length === 10 ? new Date(d + 'T12:00:00') : new Date(d);
  return dt.toLocaleDateString('pt-BR');
}

export function dateTime(d: string | null | undefined) {
  if (!d) return '—';
  return new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function duration(min: number | null | undefined) {
  const m = Math.round(Number(min ?? 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return `${h}h${r ? String(r).padStart(2, '0') : ''}`;
}

export function ago(d: string | null | undefined) {
  if (!d) return 'nunca';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return `há ${s}s`;
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} dias`;
}

export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function monthKey(d: string) {
  return d.slice(0, 7);
}

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
}

export function toNum(v: unknown, fallback = 0) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}
