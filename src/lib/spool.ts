import type { Filament, Spool } from './types';

export const MATERIALS: Record<string, number> = {
  PLA: 1.24,
  'PLA+': 1.24,
  'PLA Silk': 1.24,
  'PLA Matte': 1.24,
  'PLA-CF': 1.3,
  PETG: 1.27,
  'PETG-CF': 1.3,
  ABS: 1.04,
  ASA: 1.07,
  TPU: 1.21,
  PA: 1.14,
  'PA-CF': 1.2,
  PC: 1.2,
  PVA: 1.23,
  HIPS: 1.03,
  PP: 0.9,
};

export function remaining(s: Pick<Spool, 'initial_weight' | 'used_weight'>) {
  return Math.max(0, Number(s.initial_weight || 0) - Number(s.used_weight || 0));
}

export function remainingPct(s: Pick<Spool, 'initial_weight' | 'used_weight'>) {
  const init = Number(s.initial_weight || 0);
  if (!init) return 0;
  return Math.max(0, Math.min(100, (remaining(s) / init) * 100));
}

/** Converte gramas em metros de filamento */
export function gramsToMeters(g: number, density = 1.24, diameter = 1.75) {
  const r = diameter / 2 / 10; // cm
  const area = Math.PI * r * r; // cm²
  const volume = g / density; // cm³
  return volume / area / 100; // m
}

export function metersToGrams(m: number, density = 1.24, diameter = 1.75) {
  const r = diameter / 2 / 10;
  const area = Math.PI * r * r;
  return m * 100 * area * density;
}

/** Preço por kg do carretel (usa o preço do carretel, senão o do filamento) */
export function spoolPriceKg(s: Spool, f?: Filament | null) {
  const fil = f ?? s.filament;
  if (s.price && s.initial_weight) return (Number(s.price) / Number(s.initial_weight)) * 1000;
  if (fil?.price && fil.weight) return (Number(fil.price) / Number(fil.weight)) * 1000;
  return 0;
}

export function filamentPriceKg(f?: Filament | null) {
  if (f?.price && f.weight) return (Number(f.price) / Number(f.weight)) * 1000;
  return 0;
}

export function spoolValue(s: Spool) {
  return (remaining(s) / 1000) * spoolPriceKg(s);
}

export function spoolLabel(s: Spool) {
  const f = s.filament;
  if (!f) return `Carretel #${s.id}`;
  const vendor = f.vendor?.name ? `${f.vendor.name} ` : '';
  return `${vendor}${f.material} ${f.name}`;
}

export function filamentLabel(f: Filament) {
  const vendor = f.vendor?.name ? `${f.vendor.name} · ` : '';
  return `${vendor}${f.material} ${f.name}`;
}

export function normalizeHex(h?: string | null) {
  if (!h) return null;
  let x = h.trim().replace('#', '');
  if (x.length === 8) x = x.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(x)) return null;
  return '#' + x.toUpperCase();
}

export const SPOOL_SELECT = '*, filament:filaments(*, vendor:vendors(*))';
export const FILAMENT_SELECT = '*, vendor:vendors(*)';
