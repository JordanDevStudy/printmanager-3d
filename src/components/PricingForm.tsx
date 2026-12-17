'use client';
import { clsx } from 'clsx';
import { FileUp, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { CHANNELS, cheaperButBetter, compute, priceFor, roundTo90, shippingKey } from '@/lib/pricing';
import { matchFilament, readSliceFile } from '@/lib/slicer';
import { duration, money, num, pct } from '@/lib/format';
import { filamentLabel, filamentPriceKg, remaining, spoolPriceKg } from '@/lib/spool';
import type { CalcInput, Filament, Printer, Spool } from '@/lib/types';
import { ColorDot, Field, NumInput, useToast } from './ui';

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
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [sliced, setSliced] = useState<string | null>(null);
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

  const stockOf = (fid: number) => spools.filter((s) => s.filament_id === fid && !s.archived).reduce((a, s) => a + remaining(s), 0);

  async function importSlice(file?: File) {
    if (!file) return;
    try {
      const info = await readSliceFile(file);
      // se os filamentos já foram escolhidos na mesma quantidade, mantém e só troca as gramas
      const keep = calc.filaments.length === info.filaments.length && calc.filaments.every((f) => f.filament_id);
      const lines = info.filaments.map((f, i) => {
        const grams = Math.round(f.grams * 100) / 100;
        if (keep) return { ...calc.filaments[i], grams };
        const m = matchFilament(f, filaments, stockOf);
        return { filament_id: m?.id ?? null, grams, price_kg: (m && Math.round(priceKgOf(m.id) * 100) / 100) || 100 };
      });
      const min = Math.round(info.minutes);
      set({ filaments: lines, print_h: Math.floor(min / 60), print_m: min % 60 });
      const total = info.filaments.reduce((a, f) => a + f.grams, 0);
      setSliced(`${info.name}: ${num(total, 1)} g · ${duration(min)}${info.plates > 1 ? ` · ${info.plates} mesas somadas` : ''}. Confira o filamento e as peças por impressão.`);
    } catch (e: any) {
      setSliced(null);
      toast(e.message, 'bad');
    }
    if (fileRef.current) fileRef.current.value = '';
  }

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
  // sobe para o próximo ,90, a não ser que isso caia numa faixa de taxa mais cara e o lucro diminua
  const up = roundTo90(r.suggested);
  const rounded = compute({ ...calc, price_override: up }).profit < compute({ ...calc, price_override: r.suggested }).profit ? up - 1 : up;
  const minPrice = priceFor(r.unitCost, calc, 0);
  const channelRows = CHANNELS.map((c) => {
    const at = { ...calc, channel: c.name, fee_pct: c.fee_pct, fixed_fee: c.fixed_fee };
    const now = compute({ ...at, price_override: r.price || null });
    return { name: c.name, suggested: priceFor(r.unitCost, at), profit: now.profit, roi: now.roi };
  });
  const shipKey = shippingKey(calc.channel);
  const better = cheaperButBetter(calc, r);
  const mlNoFreight = r.price >= 79 && !calc.shipping?.['Mercado Livre'];
  const missingFreight = shipKey === 'Mercado Livre' && mlNoFreight;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0 space-y-4">
        <button
          type="button"
          className={clsx(
            'flex w-full items-center gap-3 rounded-2xl border border-dashed p-4 text-left transition-colors',
            drag ? 'border-accent bg-accent/10' : 'border-line hover:border-accent/60',
          )}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            importSlice(e.dataTransfer.files[0]);
          }}
        >
          <FileUp size={22} className="shrink-0 text-accent" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold">Preencher com o arquivo fatiado</span>
            <span className="block break-words text-xs text-muted">{sliced ?? 'Clique ou arraste um .gcode ou .gcode.3mf: gramas, tempo e cores entram sozinhos'}</span>
          </span>
        </button>
        <input ref={fileRef} type="file" accept=".gcode,.3mf" hidden onChange={(e) => importSlice(e.target.files?.[0])} />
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
                <div key={i} className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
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
                  <button className="btn-icon" onClick={() => set({ filaments: calc.filaments.filter((_, k) => k !== i) })} disabled={calc.filaments.length === 1}>
                    <X size={16} />
                  </button>
                  <div className="col-span-2 col-start-2 grid grid-cols-2 gap-2">
                    <NumInput value={line.grams} onChange={(v) => setFil(i, { grams: v ?? 0 })} suffix="g" />
                    <NumInput value={line.price_kg} onChange={(v) => setFil(i, { price_kg: v ?? 0 })} suffix="R$/kg" />
                  </div>
                  {line.filament_id && (
                    <span className={clsx('col-span-2 col-start-2 -mt-1 text-[11px]', stock < line.grams ? 'text-bad' : 'text-muted')}>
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
              <NumInput value={r.fee_pct} onChange={(v) => set({ fee_pct: v ?? 0, fixed_fee: r.fixed_fee, channel: '' })} suffix="%" />
            </Field>
            <Field label="Tarifa fixa por venda">
              <NumInput value={r.fixed_fee} onChange={(v) => set({ fixed_fee: v ?? 0, fee_pct: r.fee_pct, channel: '' })} suffix="R$" />
            </Field>
            <Field label="Frete pago por você" hint={shipKey === 'Mercado Livre' ? 'Só conta a partir de R$ 79. Veja o valor no simulador do Mercado Livre' : 'Por peça, só neste canal. Deixe 0 se o cliente paga'}>
              <NumInput value={calc.shipping?.[shipKey] ?? 0} onChange={(v) => set({ shipping: { ...calc.shipping, [shipKey]: v ?? 0 } })} suffix="R$" />
            </Field>
            <Field label="Impostos (ex: MEI/Simples)">
              <NumInput value={calc.tax_pct} onChange={(v) => set({ tax_pct: v ?? 0 })} suffix="%" />
            </Field>
            <Field label="Preço praticado (opcional)" hint="Deixe vazio para usar o sugerido">
              <NumInput value={calc.price_override} onChange={(v) => set({ price_override: v })} suffix="R$" />
            </Field>
          </div>
        </Section>

        <Section title="6. Comparar canais">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-xs text-muted">
                <th className="pb-2 text-left font-medium">Canal</th>
                <th className="pb-2 pl-2 font-medium">Preço p/ {num(calc.margin_pct)}% de margem</th>
                <th className="pb-2 pl-2 font-medium">Lucro vendendo a {money(r.price)}</th>
              </tr>
            </thead>
            <tbody>
              {channelRows.map((c) => (
                <tr key={c.name} className={clsx('border-t border-line', c.name === calc.channel && 'text-accent')}>
                  <td className="py-2 text-left">
                    <button type="button" className="text-left hover:underline" onClick={() => pickChannel(c.name)}>
                      {c.name}
                    </button>
                  </td>
                  <td className="whitespace-nowrap py-2 pl-2 text-right font-semibold">{Number.isFinite(c.suggested) ? money(c.suggested) : '—'}</td>
                  <td className={clsx('whitespace-nowrap py-2 pl-2 text-right', c.profit < 0 ? 'text-bad' : 'text-ok')}>
                    {money(c.profit)}
                    <span className={clsx('block text-[11px]', mlNoFreight && c.name.startsWith('Mercado') ? 'text-warn' : 'text-muted')}>
                      {mlNoFreight && c.name.startsWith('Mercado') ? 'falta o frete' : `ROI ${pct(c.roi)}`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      {/* Resumo */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="card overflow-hidden">
          <div className="bg-gradient-to-br from-accent/25 to-accent/5 p-5">
            <div className="stat-label">{calc.price_override ? 'Preço praticado' : 'Preço sugerido'}</div>
            <div className="text-4xl font-bold tracking-tight">{r.invalid && !calc.price_override ? '—' : money(r.price)}</div>
            {calc.price_override ? <div className="text-xs text-muted">Sugerido: {money(r.suggested)}</div> : null}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              {calc.price_override ? (
                <button className="rounded-lg bg-card/70 px-2 py-1 hover:text-accent" onClick={() => set({ price_override: null })}>
                  Voltar ao sugerido
                </button>
              ) : (
                !r.invalid && (
                  <button className="rounded-lg bg-card/70 px-2 py-1 hover:text-accent" onClick={() => set({ price_override: rounded })}>
                    Arredondar para {money(rounded)}
                  </button>
                )
              )}
              {Number.isFinite(minPrice) && <span className="text-muted">Mínimo sem prejuízo: {money(minPrice)}</span>}
            </div>
            {r.invalid && <div className="mt-1 text-xs text-bad">Margem + taxas + impostos ≥ 100%. Reduza algum deles.</div>}
            {missingFreight && (
              <div className="mt-2 rounded-lg bg-warn/15 p-2 text-xs text-warn">A partir de R$ 79 o Mercado Livre cobra o frete de você. Preencha &quot;Frete pago por você&quot;, senão este lucro fica maior que o real.</div>
            )}
            {better && (
              <button className="mt-2 w-full rounded-lg bg-info/15 p-2 text-left text-xs text-info hover:brightness-110" onClick={() => set({ price_override: Math.round(better.price * 100) / 100 })}>
                A {money(better.price)} você lucra mais ({money(better.profit)}), porque a taxa do canal é menor. Usar esse preço
              </button>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-card/70 p-2">
                <div className="text-[10px] uppercase text-muted">Lucro</div>
                <div className={clsx('font-bold', r.profit < 0 ? 'text-bad' : 'text-ok')}>{money(r.profit)}</div>
              </div>
              <div className="rounded-xl bg-card/70 p-2">
                <div className="text-[10px] uppercase text-muted">Margem</div>
                <div className={clsx('font-bold', r.margin < 0 ? 'text-bad' : '')}>{pct(r.margin, 1)}</div>
              </div>
              <div className="rounded-xl bg-card/70 p-2">
                <div className="text-[10px] uppercase text-muted">ROI</div>
                <div className={clsx('font-bold', r.roi < 0 ? 'text-bad' : '')}>{pct(r.roi)}</div>
              </div>
              <div className="rounded-xl bg-card/70 p-2">
                <div className="text-[10px] uppercase text-muted">Lucro por hora</div>
                <div className={clsx('font-bold', r.profitHour < 0 ? 'text-bad' : '')}>{money(r.profitHour)}</div>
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
              {r.shipping > 0 && (
                <div className="flex justify-between text-muted">
                  <span>Frete pago por você</span>
                  <span>{money(r.shipping)}</span>
                </div>
              )}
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
              ROI: cada R$ 1,00 gasto na peça volta com <b className="text-fg">{money(r.roi / 100)}</b> de lucro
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
