import { money, date } from './format';
import { CHANNELS, channelFees, compute, defaultCalc } from './pricing';
import { filamentPriceKg } from './spool';
import type { Filament, Order, OrderItem, OrderStatus, Printer, Product, Settings } from './types';

export const STAGES: { key: OrderStatus; label: string; dot: string; chip: string }[] = [
  { key: 'quote', label: 'Orçamento', dot: 'bg-muted', chip: 'bg-card2 text-muted' },
  { key: 'approved', label: 'Aprovado', dot: 'bg-violet', chip: 'bg-violet/15 text-violet' },
  { key: 'printing', label: 'Imprimindo', dot: 'bg-info', chip: 'bg-info/15 text-info' },
  { key: 'finishing', label: 'Acabamento', dot: 'bg-warn', chip: 'bg-warn/15 text-warn' },
  { key: 'shipped', label: 'Enviado', dot: 'bg-teal', chip: 'bg-teal/15 text-teal' },
  { key: 'delivered', label: 'Entregue', dot: 'bg-ok', chip: 'bg-ok/15 text-ok' },
];

export const CANCELLED = { key: 'cancelled' as const, label: 'Cancelado', dot: 'bg-bad', chip: 'bg-bad/15 text-bad' };

export function stageOf(s: OrderStatus) {
  return STAGES.find((x) => x.key === s) ?? CANCELLED;
}

export function nextStage(s: OrderStatus) {
  const i = STAGES.findIndex((x) => x.key === s);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1].key : null;
}

export function prevStage(s: OrderStatus) {
  const i = STAGES.findIndex((x) => x.key === s);
  return i > 0 ? STAGES[i - 1].key : null;
}

/** Custo e preço sugerido de uma peça sob medida, usando a mesma conta da calculadora */
export function customItemPricing(
  item: OrderItem,
  ctx: { settings: Settings; filaments: Filament[]; printers: Printer[]; channel: string | null },
) {
  const printer = ctx.printers.find((p) => p.id === item.printer_id) ?? ctx.printers[0] ?? null;
  const fil = ctx.filaments.find((f) => f.id === item.filament_id);
  const ch = CHANNELS.find((c) => c.name === ctx.channel);
  const base = defaultCalc(ctx.settings, printer);
  const min = Number(item.print_min || 0);
  const r = compute({
    ...base,
    filaments: [{ filament_id: item.filament_id ?? null, grams: Number(item.grams || 0), price_kg: filamentPriceKg(fil) || 100 }],
    print_h: Math.floor(min / 60),
    print_m: min % 60,
    units: 1,
    post_min: item.post_min ?? base.post_min,
    extras: item.extras ? [{ name: 'Extras', value: Number(item.extras) }] : [],
    fee_pct: ch?.fee_pct ?? base.fee_pct,
    fixed_fee: ch?.fixed_fee ?? 0,
    channel: ch?.name ?? '',
  });
  return { unitCost: r.unitCost, suggested: r.suggested };
}

export function orderTotals(o: Pick<Order, 'items' | 'channel' | 'shipping'>) {
  const total = o.items.reduce((a, i) => a + Number(i.unit_price || 0) * Number(i.qty || 0), 0);
  const cost = o.items.reduce((a, i) => a + Number(i.unit_cost || 0) * Number(i.qty || 0), 0);
  const feeSum = o.items.reduce((a, i) => {
    const price = Number(i.unit_price || 0);
    const t = price > 0 ? channelFees(o.channel, price) : null;
    return a + (t ? ((price * t.fee_pct) / 100 + t.fixed_fee) * Number(i.qty || 0) : 0);
  }, 0);
  const fees = Math.round(feeSum * 100) / 100;
  const profit = total - cost - fees - Number(o.shipping || 0);
  return { total, cost, fees, profit, margin: total > 0 ? (profit / total) * 100 : 0 };
}

/** Gramas de cada filamento que o pedido vai consumir */
export function orderFilamentNeeds(o: Order, products: Product[]) {
  const need = new Map<number, number>();
  for (const it of o.items) {
    const qty = Number(it.qty || 0);
    if (it.kind === 'custom') {
      if (it.filament_id) need.set(it.filament_id, (need.get(it.filament_id) ?? 0) + Number(it.grams || 0) * qty);
    } else {
      const p = products.find((x) => x.id === it.product_id);
      const c = p?.calc;
      if (!c?.filaments) continue;
      const units = Math.max(1, Number(c.units ?? 1));
      for (const line of c.filaments) {
        if (!line.filament_id) continue;
        need.set(line.filament_id, (need.get(line.filament_id) ?? 0) + (Number(line.grams || 0) / units) * qty);
      }
    }
  }
  return need;
}

export function dueInfo(d: string | null, status: OrderStatus) {
  if (!d || status === 'delivered' || status === 'cancelled' || status === 'shipped') return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(d + 'T00:00:00');
  const days = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (days < 0) return { text: `atrasado ${-days}d`, cls: 'bg-bad/15 text-bad', days };
  if (days === 0) return { text: 'entrega hoje', cls: 'bg-bad/15 text-bad', days };
  if (days <= 2) return { text: `faltam ${days}d`, cls: 'bg-warn/15 text-warn', days };
  return { text: date(d), cls: 'bg-card2 text-muted', days };
}

export function whatsappQuote(o: Order, businessName: string) {
  const lines = o.items.map((i) => `• ${i.qty}× ${i.name} — ${money(i.unit_price * i.qty)}`);
  const total = o.items.reduce((a, i) => a + i.unit_price * i.qty, 0);
  return [
    `Olá, ${o.customer}! 😊`,
    `Segue o orçamento da *${businessName}*${o.title ? ` para *${o.title}*` : ''}:`,
    '',
    ...lines,
    '',
    `*Total: ${money(total)}*`,
    o.due_date ? `Prazo de entrega: ${date(o.due_date)}` : null,
    o.notes ? `\nObs.: ${o.notes}` : null,
    '',
    'Posso confirmar o pedido?',
  ]
    .filter((l) => l !== null)
    .join('\n');
}
