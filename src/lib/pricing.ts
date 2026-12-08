import type { CalcInput, Printer, Sale, Settings } from './types';

export const CHANNELS: { name: string; fee_pct: number; fixed_fee: number; hint?: string }[] = [
  { name: 'Venda direta', fee_pct: 0, fixed_fee: 0 },
  { name: 'Shopee', fee_pct: 20, fixed_fee: 4, hint: 'aprox. 14% comissão + 6% frete grátis + R$4/item' },
  { name: 'Mercado Livre Clássico', fee_pct: 13, fixed_fee: 6.5, hint: 'aprox.; custo fixo vale p/ itens abaixo de R$79' },
  { name: 'Mercado Livre Premium', fee_pct: 18, fixed_fee: 6.5, hint: 'aprox.; custo fixo vale p/ itens abaixo de R$79' },
  { name: 'Elo7', fee_pct: 18, fixed_fee: 0, hint: 'aprox.' },
  { name: 'Instagram / WhatsApp (cartão)', fee_pct: 5, fixed_fee: 0, hint: 'taxa da maquininha / link de pagamento' },
];

export function defaultCalc(s?: Partial<Settings> | null, printer?: Printer | null): CalcInput {
  return {
    filaments: [{ filament_id: null, grams: 50, price_kg: 100 }],
    print_h: 2,
    print_m: 0,
    units: 1,
    printer_id: printer?.id ?? null,
    power_w: printer?.power_w ?? 150,
    energy_price: s?.energy_price ?? 0.95,
    machine_price: printer?.purchase_price ?? 0,
    machine_life_h: printer?.life_hours ?? 5000,
    maintenance_h: printer?.maintenance_hour ?? 0.5,
    prep_min: 5,
    post_min: 5,
    labor_hour: s?.labor_hour ?? 25,
    failure_pct: s?.failure_pct ?? 5,
    extras: [],
    packaging: 0,
    margin_pct: s?.margin_pct ?? 50,
    fee_pct: s?.fee_pct ?? 0,
    fixed_fee: 0,
    tax_pct: s?.tax_pct ?? 0,
    channel: 'Venda direta',
    price_override: null,
  };
}

export function mergeCalc(base: CalcInput, partial?: Partial<CalcInput> | null): CalcInput {
  if (!partial) return base;
  const out = { ...base, ...partial } as CalcInput;
  out.filaments = partial.filaments?.length ? partial.filaments : base.filaments;
  out.extras = partial.extras ?? base.extras;
  return out;
}

export type CalcResult = {
  hours: number;
  totalGrams: number;
  perPrint: { material: number; energy: number; depreciation: number; maintenance: number; failure: number; prep: number };
  perUnit: {
    material: number;
    energy: number;
    machine: number;
    failure: number;
    labor: number;
    extras: number;
    packaging: number;
  };
  unitCost: number;
  suggested: number;
  price: number;
  fees: number;
  taxes: number;
  profit: number;
  margin: number;
  markup: number;
  invalid: boolean;
};

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function priceFor(unitCost: number, c: Pick<CalcInput, 'margin_pct' | 'fee_pct' | 'tax_pct' | 'fixed_fee'>, margin = c.margin_pct) {
  const den = 1 - (n(c.fee_pct) + n(c.tax_pct) + n(margin)) / 100;
  if (den <= 0) return NaN;
  return (unitCost + n(c.fixed_fee)) / den;
}

export function compute(c: CalcInput): CalcResult {
  const units = Math.max(1, n(c.units));
  const hours = n(c.print_h) + n(c.print_m) / 60;
  const totalGrams = c.filaments.reduce((a, f) => a + n(f.grams), 0);
  const material = c.filaments.reduce((a, f) => a + (n(f.grams) / 1000) * n(f.price_kg), 0);
  const energy = (n(c.power_w) / 1000) * hours * n(c.energy_price);
  const depreciation = n(c.machine_life_h) > 0 ? (n(c.machine_price) / n(c.machine_life_h)) * hours : 0;
  const maintenance = n(c.maintenance_h) * hours;
  const failure = ((material + energy + depreciation + maintenance) * n(c.failure_pct)) / 100;
  const prep = (n(c.prep_min) / 60) * n(c.labor_hour);

  const extras = c.extras.reduce((a, e) => a + n(e.value), 0);
  const perUnit = {
    material: material / units,
    energy: energy / units,
    machine: (depreciation + maintenance) / units,
    failure: failure / units,
    labor: prep / units + (n(c.post_min) / 60) * n(c.labor_hour),
    extras,
    packaging: n(c.packaging),
  };
  const unitCost = Object.values(perUnit).reduce((a, b) => a + b, 0);
  const suggested = priceFor(unitCost, c);
  const invalid = !Number.isFinite(suggested);
  const price = c.price_override && c.price_override > 0 ? n(c.price_override) : invalid ? 0 : suggested;
  const fees = (price * n(c.fee_pct)) / 100 + n(c.fixed_fee);
  const taxes = (price * n(c.tax_pct)) / 100;
  const profit = price - fees - taxes - unitCost;
  return {
    hours,
    totalGrams,
    perPrint: { material, energy, depreciation, maintenance, failure, prep },
    perUnit,
    unitCost,
    suggested: invalid ? 0 : suggested,
    price,
    fees,
    taxes,
    profit,
    margin: price > 0 ? (profit / price) * 100 : 0,
    markup: unitCost > 0 ? price / unitCost : 0,
    invalid,
  };
}

export function saleTotals(s: Sale) {
  const gross = Number(s.unit_price) * Number(s.qty);
  const cost = Number(s.unit_cost || 0) * Number(s.qty);
  const fees = Number(s.fees || 0) + Number(s.shipping || 0);
  return { gross, cost, fees, profit: gross - cost - fees };
}

/** Custo de uma impressão já feita (para o histórico) */
export function jobCost(opts: {
  usage: { grams: number; price_kg: number }[];
  minutes: number;
  printer?: Printer | null;
  energy_price: number;
}) {
  const h = opts.minutes / 60;
  const mat = opts.usage.reduce((a, u) => a + (u.grams / 1000) * u.price_kg, 0);
  const p = opts.printer;
  const energy = p ? (p.power_w / 1000) * h * opts.energy_price : 0;
  const machine = p ? (p.life_hours ? (p.purchase_price / p.life_hours) * h : 0) + p.maintenance_hour * h : 0;
  return mat + energy + machine;
}
