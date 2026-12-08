'use client';
import { clsx } from 'clsx';
import { Plus, X } from 'lucide-react';
import { useMemo } from 'react';
import { CHANNELS, compute, priceFor } from '@/lib/pricing';
import { money, num, pct } from '@/lib/format';
import { filamentLabel, filamentPriceKg, remaining, spoolPriceKg } from '@/lib/spool';
import type { CalcInput, Filament, Printer, Spool } from '@/lib/types';
import { ColorDot, Field, NumInput } from './ui';

function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

const COLORS = ['#fb802c', '#5a91ff', '#34c770', '#f5b428', '#c06cff', '#ff5d8f', '#2dd4bf'];

export function PricingForm({
  calc,
  onChange,
  filaments,
  printers,
  spools,
}: {
  calc: CalcInput;
  onChange: (c: CalcInput) => void;
  filaments: Filament[];
  printers: Printer[];
  spools: Spool[];
}) {
  const set = (p: Partial<CalcInput>) => onChange({ ...calc, ...p });
  const r = useMemo(() => compute(calc), [calc]);

  // preço/kg médio do estoque por filamento (usa o preço real dos carretéis quando houver)
  const priceKgOf = (fid: number | null) => {
    if (!fid) return 0;
    const sp = spools.filter((s) => s.filament_id === fid && !s.archived && spoolPriceKg(s) > 0);
    if (sp.length) return sp.reduce((a, s) => a + spoolPriceKg(s), 0) / sp.length;
    return filamentPriceKg(filaments.find((f) => f.id === fid));
  };

  const setFil = (i: number, p: Partial<CalcInput['filaments'][number]>) =>
    set({ filaments: calc.filaments.map((f, k) => (k === i ? { ...f, ...p } : f)) });

  function pickPrinter(id: number | null) {
    const p = printers.find((x) => x.id === id);
    set({
      printer_id: id,
      ...(p ? { power_w: p.power_w, machine_price: p.purchase_price, machine_life_h: p.life_hours, maintenance_h: p.maintenance_hour } : {}),
    });
  }

  function pickChannel(name: string) {
    const c = CHANNELS.find((x) => x.name === name);
    set({ channel: name, ...(c ? { fee_pct: c.fee_pct, fixed_fee: c.fixed_fee } : {}) });
  }

  const breakdown = [
    { label: 'Filamento', v: r.perUnit.material },
    { label: 'Energia', v: r.perUnit.energy },
    { label: 'Máquina (depreciação + manutenção)', v: r.perUnit.machine },
    { label: 'Taxa de falha', v: r.perUnit.failure },
    { label: 'Mão de obra', v: r.perUnit.labor },
    { label: 'Extras / acabamento', v: r.perUnit.extras },
    { label: 'Embalagem', v: r.perUnit.packaging },
  ].filter((b) => b.v > 0.0001);

  const channel = CHANNELS.find((c) => c.name === calc.channel);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <Section
          title="1. Material"
          right={
            <button className="btn px-2.5 py-1 text-xs" onClick={() => set({ filaments: [...calc.filaments, { filament_id: null, grams: 0, price_kg: 100 }] })}>
              <Plus size={14} /> Cor / material
            </button>
          }
        >
          <div className="space-y-2">
            {calc.filaments.map((line, i) => {
              const fil = filaments.find((f) => f.id === line.filament_id);
              const stock = spools.filter((s) => s.filament_id === line.filament_id && !s.archived).reduce((a, s) => a + remaining(s), 0);
              return (
                <div key={i} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:grid-cols-[auto_1fr_110px_120px_auto]">
                  <ColorDot hex={fil?.color_hex} multi={fil?.multi_color_hexes} size={22} />
                  <select
                    className="input min-w-0"
                    value={line.filament_id ?? ''}
                    onChange={(e) => {
                      const id = e.target.value ? Number(e.target.value) : null;
                      setFil(i, { filament_id: id, price_kg: id ? Math.round(priceKgOf(id) * 100) / 100 || line.price_kg : line.price_kg });
                    }}
                  >
                    <option value="">Filamento genérico</option>
                    {filaments.map((f) => (
                      <option key={f.id} value={f.id}>
                        {filamentLabel(f)}
                      </option>
                    ))}
                  </select>
                  <button className="btn-icon sm:order-last" onClick={() => set({ filaments: calc.filaments.filter((_, k) => k !== i) })} disabled={calc.filaments.length === 1}>
                    <X size={16} />
                  </button>
                  <NumInput className="col-span-1 col-start-2 sm:col-start-auto" value={line.grams} onChange={(v) => setFil(i, { grams: v ?? 0 })} suffix="g" />
                  <NumInput className="sm:col-start-auto" value={line.price_kg} onChange={(v) => setFil(i, { price_kg: v ?? 0 })} suffix="R$/kg" />
                  {line.filament_id && (
                    <span className={clsx('col-span-3 -mt-1 pl-8 text-[11px] sm:col-span-5', stock < line.grams ? 'text-bad' : 'text-muted')}>
                      Estoque: {num(stock)} g{stock < line.grams ? ' — insuficiente!' : ''}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="Peças por impressão (mesa)" hint="Os custos da impressão são divididos por este número">
              <NumInput value={calc.units} onChange={(v) => set({ units: Math.max(1, Math.round(v ?? 1)) })} suffix="un" />
            </Field>
            <Field label="Taxa de falha" hint="Reserva para impressões perdidas">
              <NumInput value={calc.failure_pct} onChange={(v) => set({ failure_pct: v ?? 0 })} suffix="%" />
            </Field>
          </div>
        </Section>

        <Section title="2. Tempo e máquina">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Impressora" className="col-span-2 sm:col-span-1">
              <select className="input" value={calc.printer_id ?? ''} onChange={(e) => pickPrinter(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Personalizada</option>
                {printers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Horas">
              <NumInput value={calc.print_h} onChange={(v) => set({ print_h: v ?? 0 })} suffix="h" />
            </Field>
            <Field label="Minutos">
              <NumInput value={calc.print_m} onChange={(v) => set({ print_m: v ?? 0 })} suffix="min" />
            </Field>
            <Field label="Consumo">
              <NumInput value={calc.power_w} onChange={(v) => set({ power_w: v ?? 0 })} suffix="W" />
            </Field>
            <Field label="Energia">
              <NumInput value={calc.energy_price} onChange={(v) => set({ energy_price: v ?? 0 })} suffix="R$/kWh" />
            </Field>
            <Field label="Valor da máquina">
              <NumInput value={calc.machine_price} onChange={(v) => set({ machine_price: v ?? 0 })} suffix="R$" />
            </Field>
            <Field label="Vida útil">
              <NumInput value={calc.machine_life_h} onChange={(v) => set({ machine_life_h: v ?? 0 })} suffix="h" />
            </Field>
            <Field label="Manutenção">
              <NumInput value={calc.maintenance_h} onChange={(v) => set({ maintenance_h: v ?? 0 })} suffix="R$/h" />
            </Field>
          </div>
        </Section>

        <Section title="3. Mão de obra">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Preparo / fatiar" hint="por impressão">
              <NumInput value={calc.prep_min} onChange={(v) => set({ prep_min: v ?? 0 })} suffix="min" />
            </Field>
            <Field label="Pós-processo" hint="por peça">
              <NumInput value={calc.post_min} onChange={(v) => set({ post_min: v ?? 0 })} suffix="min" />
            </Field>
            <Field label="Valor da hora">
              <NumInput value={calc.labor_hour} onChange={(v) => set({ labor_hour: v ?? 0 })} suffix="R$/h" />
            </Field>
          </div>
        </Section>

        <Section
          title="4. Custos extras (por peça)"
          right={
            <button className="btn px-2.5 py-1 text-xs" onClick={() => set({ extras: [...calc.extras, { name: '', value: 0 }] })}>
              <Plus size={14} /> Custo
            </button>
          }
        >
          <div className="space-y-2">
            {calc.extras.length === 0 && <p className="text-xs text-muted">Ímãs, insertos, tinta, verniz, chaveiro, LED, etiqueta…</p>}
            {calc.extras.map((e, i) => (
              <div key={i} className="flex gap-2">
                <input
                  className="input flex-1"
                  placeholder="Descrição"
                  value={e.name}
                  onChange={(ev) => set({ extras: calc.extras.map((x, k) => (k === i ? { ...x, name: ev.target.value } : x)) })}
                />
                <NumInput
                  className="w-32"
                  value={e.value}
                  onChange={(v) => set({ extras: calc.extras.map((x, k) => (k === i ? { ...x, value: v ?? 0 } : x)) })}
                  suffix="R$"
                />
                <button className="btn-icon" onClick={() => set({ extras: calc.extras.filter((_, k) => k !== i) })}>
                  <X size={16} />
                </button>
              </div>
            ))}
            <Field label="Embalagem (por peça)">
              <NumInput value={calc.packaging} onChange={(v) => set({ packaging: v ?? 0 })} suffix="R$" />
            </Field>
          </div>
        </Section>

        <Section title="5. Venda">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Canal de venda" className="col-span-2 sm:col-span-3" hint={channel?.hint}>
              <select className="input" value={calc.channel ?? ''} onChange={(e) => pickChannel(e.target.value)}>
                <option value="">Personalizado</option>
                {CHANNELS.map((c) => (
                  <option key={c.name}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Margem de lucro desejada">
              <NumInput value={calc.margin_pct} onChange={(v) => set({ margin_pct: v ?? 0 })} suffix="%" />
            </Field>
            <Field label="Taxa da plataforma">
              <NumInput value={calc.fee_pct} onChange={(v) => set({ fee_pct: v ?? 0, channel: '' })} suffix="%" />
            </Field>
            <Field label="Tarifa fixa por venda">
              <NumInput value={calc.fixed_fee} onChange={(v) => set({ fixed_fee: v ?? 0, channel: '' })} suffix="R$" />
            </Field>
            <Field label="Impostos (ex: MEI/Simples)">
              <NumInput value={calc.tax_pct} onChange={(v) => set({ tax_pct: v ?? 0 })} suffix="%" />
            </Field>
            <Field label="Preço praticado (opcional)" hint="Deixe vazio para usar o sugerido">
              <NumInput value={calc.price_override} onChange={(v) => set({ price_override: v })} suffix="R$" />
            </Field>
          </div>
        </Section>
      </div>

      {/* Resumo */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="card overflow-hidden">
          <div className="bg-gradient-to-br from-accent/25 to-accent/5 p-5">
            <div className="stat-label">{calc.price_override ? 'Preço praticado' : 'Preço sugerido'}</div>
            <div className="text-4xl font-bold tracking-tight">{r.invalid && !calc.price_override ? '—' : money(r.price)}</div>
            {calc.price_override ? <div className="text-xs text-muted">Sugerido: {money(r.suggested)}</div> : null}
            {r.invalid && <div className="mt-1 text-xs text-bad">Margem + taxas + impostos ≥ 100%. Reduza algum deles.</div>}
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-card/70 p-2">
                <div className="text-[10px] uppercase text-muted">Lucro</div>
                <div className={clsx('font-bold', r.profit < 0 ? 'text-bad' : 'text-ok')}>{money(r.profit)}</div>
              </div>
              <div className="rounded-xl bg-card/70 p-2">
                <div className="text-[10px] uppercase text-muted">Margem</div>
                <div className={clsx('font-bold', r.margin < 0 ? 'text-bad' : '')}>{pct(r.margin, 1)}</div>
              </div>
              <div className="rounded-xl bg-card/70 p-2">
                <div className="text-[10px] uppercase text-muted">Markup</div>
                <div className="font-bold">{num(r.markup, 2)}×</div>
              </div>
            </div>
          </div>
          <div className="p-5">
            <div className="mb-2 flex h-3 overflow-hidden rounded-full bg-card2">
              {breakdown.map((b, i) => (
                <div key={b.label} style={{ width: `${(b.v / (r.unitCost || 1)) * 100}%`, background: COLORS[i % COLORS.length] }} />
              ))}
            </div>
            <div className="space-y-1.5 text-sm">
              {breakdown.map((b, i) => (
                <div key={b.label} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                    {b.label}
                  </span>
                  <span>{money(b.v)}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-line pt-2 font-semibold">
                <span>Custo por peça</span>
                <span>{money(r.unitCost)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Taxas da plataforma</span>
                <span>{money(r.fees)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Impostos</span>
                <span>{money(r.taxes)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-2 font-semibold">
                <span>Lucro líquido por peça</span>
                <span className={r.profit < 0 ? 'text-bad' : 'text-ok'}>{money(r.profit)}</span>
              </div>
            </div>
            <div className="mt-4 rounded-xl bg-card2 p-3 text-xs text-muted">
              {num(r.totalGrams)} g · {num(r.hours, 2)} h por impressão · {calc.units} peça(s)
              <br />
              Lucro por hora de máquina: <b className="text-fg">{money(r.hours > 0 ? (r.profit * calc.units) / r.hours : 0)}</b>
            </div>
            <div className="mt-4">
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">Preço por margem</div>
              <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                {[20, 30, 40, 50, 60, 70].map((m) => {
                  const p = priceFor(r.unitCost, calc, m);
                  return (
                    <button
                      key={m}
                      className={clsx('rounded-lg p-1.5', calc.margin_pct === m && !calc.price_override ? 'bg-accent/20 text-accent' : 'bg-card2 hover:brightness-110')}
                      onClick={() => set({ margin_pct: m, price_override: null })}
                    >
                      <div className="text-muted">{m}%</div>
                      <div className="font-semibold">{Number.isFinite(p) ? money(p) : '—'}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
