import type { CalcInput, Printer, Sale, Settings } from './types';

/** Taxa que vale para preços abaixo de `below` */
export type FeeTier = { below: number; fee_pct: number; fixed_fee: number; noShipping?: boolean };
export type Channel = { name: string; fee_pct: number; fixed_fee: number; tiers?: FeeTier[]; hint?: string };

const ML_HINT = 'Aproximado: a comissão muda por categoria. Até R$ 78,99 conta R$ 6,50 fixos; a partir de R$ 79 sai o fixo e entra o frete grátis pago por você';
const mlTiers = (fee_pct: number): FeeTier[] => [
  { below: 79, fee_pct, fixed_fee: 6.5, noShipping: true },
  { below: Infinity, fee_pct, fixed_fee: 0 },
];

export const CHANNELS: Channel[] = [
  { name: 'Venda direta', fee_pct: 0, fixed_fee: 0 },
  {
    name: 'Shopee',
    fee_pct: 20,
    fixed_fee: 4.5,
    // tabela de 2026 (conferida em dez/2026)
    tiers: [
      { below: 80, fee_pct: 20, fixed_fee: 4.5 },
      { below: 100, fee_pct: 14, fixed_fee: 16 },
      { below: 200, fee_pct: 14, fixed_fee: 20 },
      { below: Infinity, fee_pct: 14, fixed_fee: 26 },
    ],
    hint: 'Muda conforme o preço: até R$ 79,99 é 20% + R$ 4,50; até R$ 99,99 é 14% + R$ 16; até R$ 199,99 é 14% + R$ 20; acima, 14% + R$ 26',
  },
  { name: 'Mercado Livre Clássico', fee_pct: 13, fixed_fee: 6.5, tiers: mlTiers(13), hint: ML_HINT },
  { name: 'Mercado Livre Premium', fee_pct: 18, fixed_fee: 6.5, tiers: mlTiers(18), hint: ML_HINT },
  { name: 'Elo7', fee_pct: 18, fixed_fee: 0, hint: 'aprox.' },
  { name: 'Instagram / WhatsApp (cartão)', fee_pct: 5, fixed_fee: 0, hint: 'taxa da maquininha / link de pagamento' },
];

/** Taxas do canal para um preço de venda (Shopee e Mercado Livre cobram por faixa de preço). */
export function channelFees(name: string | null | undefined, unitPrice: number) {
  const c = CHANNELS.find((x) => x.name === name);
  if (!c) return null;
  const t = c.tiers?.find((x) => unitPrice < x.below) ?? c;
  return { fee_pct: t.fee_pct, fixed_fee: t.fixed_fee, noShipping: 'noShipping' in t && !!t.noShipping };
}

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
    shipping: {},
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
  fee_pct: number;
  fixed_fee: number;
  suggested: number;
  price: number;
  fees: number;
  shipping: number;
  taxes: number;
  profit: number;
  margin: number;
  /** lucro sobre o que foi gasto na peça (100% = dobrou o dinheiro) */
  roi: number;
  profitHour: number;
  markup: number;
  invalid: boolean;
};

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

type FeeInput = Pick<CalcInput, 'margin_pct' | 'fee_pct' | 'tax_pct' | 'fixed_fee' | 'channel' | 'shipping'>;

/** O frete é o mesmo no Clássico e no Premium, então os dois dividem a mesma chave. */
export const shippingKey = (channel?: string) => (channel?.startsWith('Mercado Livre') ? 'Mercado Livre' : channel ?? '');
const shippingOf = (c: Pick<CalcInput, 'channel' | 'shipping'>) => n(c.shipping?.[shippingKey(c.channel)]);

/** Preço que dá a margem pedida. Com taxa por faixa, usa a faixa em que o próprio preço cai. */
export function priceFor(unitCost: number, c: FeeInput, margin = c.margin_pct) {
  const solve = (fee: number, fixed: number) => {
    const den = 1 - (n(fee) + n(c.tax_pct) + n(margin)) / 100;
    return den <= 0 ? NaN : (unitCost + n(fixed)) / den;
  };
  const tiers = CHANNELS.find((x) => x.name === c.channel)?.tiers;
  const ship = shippingOf(c);
  if (!tiers) return solve(c.fee_pct, n(c.fixed_fee) + ship);
  let from = 0;
  for (const t of tiers) {
    const p = Math.max(from, solve(t.fee_pct, t.fixed_fee + (t.noShipping ? 0 : ship)));
    if (p < t.below) return p;
    from = t.below;
  }
  return NaN;
}

/** Próximo preço terminado em ,90 */
export function roundTo90(price: number) {
  return Math.ceil(Math.round((price - 0.9) * 100) / 100) + 0.9;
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
  const tiered = CHANNELS.find((x) => x.name === c.channel)?.tiers ? channelFees(c.channel, price) : null;
  const fee_pct = tiered?.fee_pct ?? n(c.fee_pct);
  const fixed_fee = tiered?.fixed_fee ?? n(c.fixed_fee);
  const fees = (price * fee_pct) / 100 + fixed_fee;
  const shipping = tiered?.noShipping ? 0 : shippingOf(c);
  const taxes = (price * n(c.tax_pct)) / 100;
  const profit = price - fees - shipping - taxes - unitCost;
  return {
    hours,
    totalGrams,
    perPrint: { material, energy, depreciation, maintenance, failure, prep },
    perUnit,
    unitCost,
    fee_pct,
    fixed_fee,
    suggested: invalid ? 0 : suggested,
    price,
    fees,
    shipping,
    taxes,
    profit,
    margin: price > 0 ? (profit / price) * 100 : 0,
    roi: unitCost > 0 ? (profit / unitCost) * 100 : 0,
    profitHour: hours > 0 ? (profit * units) / hours : 0,
    markup: unitCost > 0 ? price / unitCost : 0,
    invalid,
  };
}

/**
 * Logo acima de um degrau de taxa dá para lucrar MAIS cobrando menos
 * (ex.: Shopee a R$ 79,90 em vez de R$ 85). Devolve esse preço, se existir.
 */
export function cheaperButBetter(c: CalcInput, r: CalcResult): { price: number; profit: number } | null {
  const tiers = CHANNELS.find((x) => x.name === c.channel)?.tiers ?? [];
  let best: { price: number; profit: number } | null = null;
  for (const t of tiers) {
    if (t.below > r.price) break;
    const price = t.below - 0.1;
    const { profit } = compute({ ...c, price_override: price });
    if (profit > Math.max(r.profit, best?.profit ?? 0) + 0.01) best = { price, profit };
  }
  return best;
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
