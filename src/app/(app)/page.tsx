'use client';
import { clsx } from 'clsx';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calculator,
  Disc3,
  Flame,
  Printer as PrinterIcon,
  ScrollText,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '@/components/AppProvider';
import { Bar, ColorDot, Loading, Logo, Ring, Stat } from '@/components/ui';
import { useRows } from '@/lib/data';
import { dateTime, duration, grams, money, monthKey, monthLabel, num, todayISO } from '@/lib/format';
import { saleTotals } from '@/lib/pricing';
import { STATE_LABEL, liveState } from '@/lib/printers';
import { fireQuickAction } from '@/lib/quick';
import { SPOOL_SELECT, remaining, remainingPct, spoolLabel, spoolValue } from '@/lib/spool';
import type { Expense, Printer, PrintJob, Product, Sale, Spool } from '@/lib/types';

const PALETTE = ['#ff802c', '#5c96ff', '#34cd78', '#faba32', '#a078ff', '#2dd4bf', '#ff5a64'];
const tooltipStyle = { background: 'rgb(var(--card))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12 };

function shiftMonth(key: string, d: number) {
  const [y, m] = key.split('-').map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export default function Dashboard() {
  const router = useRouter();
  const { settings } = useApp();
  const spools = useRows<Spool>('spools', SPOOL_SELECT);
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });
  const jobs = useRows<PrintJob>('print_jobs', '*', { column: 'started_at', ascending: false });
  const sales = useRows<Sale>('sales', '*', { column: 'date', ascending: false });
  const expenses = useRows<Expense>('expenses', '*', { column: 'date', ascending: false });
  const products = useRows<Product>('products', 'id, name, stock_qty, active', { column: 'name', ascending: true });

  useEffect(() => {
    const t = setInterval(printers.reload, 15000);
    return () => clearInterval(t);
  }, [printers.reload]);

  const active = spools.rows.filter((s) => !s.archived);
  const stockG = active.reduce((a, s) => a + remaining(s), 0);
  const stockV = active.reduce((a, s) => a + spoolValue(s), 0);
  const low = active.filter((s) => remaining(s) <= settings.low_stock_g).sort((a, b) => remaining(a) - remaining(b));
  const review = jobs.rows.filter((j) => j.status === 'review');

  const month = todayISO().slice(0, 7);
  const mSales = sales.rows.filter((s) => monthKey(s.date) === month);
  const gross = mSales.reduce((a, s) => a + saleTotals(s).gross, 0);
  const mExp = expenses.rows.filter((e) => monthKey(e.date) === month).reduce((a, e) => a + Number(e.amount), 0);
  const profit = mSales.reduce((a, s) => a + saleTotals(s).profit, 0) - mExp;

  const mJobs = jobs.rows.filter((j) => j.started_at && monthKey(j.started_at) === month && j.status !== 'printing');
  const mUsed = mJobs.reduce((a, j) => a + j.usage.reduce((b, u) => b + Number(u.grams || 0), 0), 0);
  const mHours = mJobs.reduce((a, j) => a + Number(j.duration_min || 0), 0) / 60;
  const printingNow = printers.rows.filter((p) => ['printing', 'paused'].includes(liveState(p))).length;

  const revenue = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((k) => {
      const s = sales.rows.filter((x) => monthKey(x.date) === k);
      const e = expenses.rows.filter((x) => monthKey(x.date) === k).reduce((a, x) => a + Number(x.amount), 0);
      return {
        name: monthLabel(k),
        Faturamento: Math.round(s.reduce((a, x) => a + saleTotals(x).gross, 0) * 100) / 100,
        Lucro: Math.round((s.reduce((a, x) => a + saleTotals(x).profit, 0) - e) * 100) / 100,
      };
    });
  }, [sales.rows, expenses.rows, month]);

  const byMaterial = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of active) m.set(s.filament?.material ?? '?', (m.get(s.filament?.material ?? '?') ?? 0) + remaining(s));
    return Array.from(m.entries())
      .map(([name, g]) => ({ name, value: Math.round(g) }))
      .sort((a, b) => b.value - a.value);
  }, [active]);

  const noStock = products.rows.filter((p) => p.active && p.stock_qty <= 0).length;
  const recent = jobs.rows.filter((j) => j.status !== 'printing').slice(0, 5);

  if (spools.loading || printers.loading) return <Loading />;
  const empty = spools.rows.length === 0 && printers.rows.length === 0;

  const quick = (href: string) => {
    router.push(href);
    const h = href.includes('#') ? href.slice(href.indexOf('#')) : '';
    if (h) setTimeout(() => fireQuickAction(h), 80);
  };

  return (
    <div className="space-y-5">
      {/* ===== Hero ===== */}
      <div className="card relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-accent/20 via-violet/10 to-transparent" />
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
        <Logo size={240} className="pointer-events-none absolute -bottom-20 right-[28%] hidden rotate-[-12deg] opacity-[0.07] sm:block" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-muted">{settings.business_name}</p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{greeting()}! 👋</h1>
            <p className="mt-1.5 text-sm text-muted">
              {printers.rows.length > 0
                ? printingNow > 0
                  ? `${printingNow} de ${printers.rows.length} impressora(s) trabalhando agora.`
                  : `${printers.rows.length} impressora(s) livre(s).`
                : 'Vamos configurar sua oficina.'}
              {review.length > 0 && ` ${review.length} impressão(ões) para revisar.`}
            </p>
          </div>
          <div className="grid w-full grid-cols-4 gap-2 sm:w-auto">
            {[
              { h: '/spools#new', l: 'Carretel', i: Disc3, c: 'text-teal' },
              { h: '/jobs#new', l: 'Impressão', i: ScrollText, c: 'text-info' },
              { h: '/finance#sale', l: 'Venda', i: ShoppingCart, c: 'text-ok' },
              { h: '/calculator', l: 'Preço', i: Calculator, c: 'text-violet' },
            ].map(({ h, l, i: Icon, c }) => (
              <button key={h} onClick={() => quick(h)} className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-card/70 px-3 py-3 text-xs font-semibold backdrop-blur transition hover:-translate-y-0.5 hover:border-accent/40 sm:w-20">
                <Icon size={20} className={c} />
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {empty && (
        <div className="card p-5">
          <h2 className="font-bold">Primeiros passos</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['/settings', '1. Configurações', 'Energia, sua hora, margem'],
              ['/printers', '2. Impressoras', 'Bambu Lab e AD5X'],
              ['/filaments', '3. Filamentos', 'Importe do SpoolmanDB'],
              ['/spools', '4. Carretéis', 'Estoque + etiquetas QR'],
              ['/calculator', '5. Calculadora', 'Precifique produtos'],
            ].map(([href, t, d]) => (
              <Link key={href} href={href} className="rounded-xl border border-line bg-card2/50 p-3 transition hover:border-accent/50">
                <div className="text-sm font-bold">{t}</div>
                <div className="text-xs text-muted">{d}</div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {review.length > 0 && (
        <Link href="/jobs" className="flex items-center gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-3.5 text-sm transition hover:bg-warn/15">
          <span className="icon-tile h-9 w-9 bg-warn/20 text-warn">
            <AlertCircle size={18} />
          </span>
          <span className="flex-1">
            <b>{review.length}</b> impressão(ões) terminaram — confirme o filamento usado para atualizar o estoque.
          </span>
          <ArrowRight size={18} className="text-warn" />
        </Link>
      )}

      {/* ===== KPIs ===== */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Filamento em estoque" value={grams(stockG)} sub={`${active.length} carretéis · ${money(stockV)}`} icon={<Disc3 size={18} />} tone="bg-teal/15 text-teal" glow="bg-teal/20" />
        <Stat label="Consumido no mês" value={grams(mUsed)} sub={`${mJobs.length} impressões · ${num(mHours, 1)} h`} icon={<Flame size={18} />} tone="bg-info/15 text-info" glow="bg-info/20" />
        <Stat label="Faturamento do mês" value={money(gross)} sub={`${mSales.length} venda(s)`} icon={<Wallet size={18} />} tone="bg-violet/15 text-violet" glow="bg-violet/20" />
        <Stat
          label="Resultado do mês"
          value={<span className={profit < 0 ? 'text-bad' : 'text-ok'}>{money(profit)}</span>}
          sub="vendas − custos − despesas"
          icon={<TrendingUp size={18} />}
          tone="bg-ok/15 text-ok"
          glow="bg-ok/20"
        />
      </div>

      {/* ===== Impressoras + estoque baixo ===== */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SectionTitle title="Impressoras" href="/printers" />
          {printers.rows.length === 0 ? (
            <Link href="/printers" className="card flex items-center gap-3 border-dashed p-5 text-sm text-muted hover:border-accent/50">
              <PrinterIcon size={20} /> Cadastre suas impressoras para acompanhar status e custos
            </Link>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {printers.rows.map((p) => {
                const state = liveState(p);
                const meta = STATE_LABEL[state];
                const st = p.status;
                const printing = state === 'printing' || state === 'paused';
                const loaded = spools.rows.filter((s) => s.printer_id === p.id).sort((a, b) => String(a.slot).localeCompare(String(b.slot)));
                return (
                  <Link key={p.id} href="/printers" className="card card-hover flex items-center gap-4 p-4">
                    <Ring value={printing ? st?.progress ?? 0 : 0} size={68} tone={state === 'paused' ? 'rgb(var(--warn))' : 'rgb(var(--info))'}>
                      {printing ? `${num(st?.progress ?? 0)}%` : <PrinterIcon size={22} className="text-muted" />}
                    </Ring>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-bold">{p.name}</span>
                        <span className={clsx('chip shrink-0', meta.cls)}>{meta.label}</span>
                      </div>
                      {printing && st ? (
                        <>
                          <div className="mt-0.5 truncate text-xs text-muted">{st.file}</div>
                          <div className="mt-1 text-xs font-semibold">
                            faltam {duration(st.remaining_min)} · {num(st.nozzle ?? 0)}°/{num(st.bed ?? 0)}°
                          </div>
                        </>
                      ) : (
                        <div className="mt-2 flex items-center gap-1.5">
                          {loaded.length ? (
                            loaded.map((s) => (
                              <span key={s.id} title={`${s.slot}: ${spoolLabel(s)}`}>
                                <ColorDot hex={s.filament?.color_hex} multi={s.filament?.multi_color_hexes} size={20} />
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-muted">Nenhum carretel vinculado</span>
                          )}
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <SectionTitle title="Estoque baixo" href="/spools" />
          <div className="card p-4">
            {low.length === 0 ? (
              <div className="flex items-center gap-3 text-sm text-muted">
                <span className="icon-tile h-9 w-9 bg-ok/15 text-ok">✓</span> Nenhum carretel acabando.
              </div>
            ) : (
              <div className="space-y-3">
                {low.slice(0, 5).map((s) => (
                  <Link key={s.id} href={`/spools/${s.id}`} className="flex items-center gap-3">
                    <ColorDot hex={s.filament?.color_hex} multi={s.filament?.multi_color_hexes} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{spoolLabel(s)}</span>
                        <span className="shrink-0 font-bold text-bad">{grams(remaining(s))}</span>
                      </div>
                      <Bar value={remainingPct(s)} className="mt-1.5 h-1.5" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
            {noStock > 0 && (
              <Link href="/products" className="mt-4 flex items-center gap-2 rounded-xl bg-card2 p-2.5 text-xs font-medium">
                <AlertTriangle size={15} className="text-warn" /> {noStock} produto(s) sem peças prontas
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* ===== Gráficos ===== */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card p-4 sm:p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-bold">Faturamento e lucro</h2>
              <p className="text-xs text-muted">Últimos 6 meses</p>
            </div>
            <Link href="/finance" className="text-xs font-semibold text-muted hover:text-fg">
              Financeiro →
            </Link>
          </div>
          <div className="h-56">
            <ResponsiveContainer>
              <AreaChart data={revenue} margin={{ left: -10, right: 4 }}>
                <defs>
                  <linearGradient id="gFat" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--accent))" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gLuc" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--ok))" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="rgb(var(--ok))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} width={50} />
                <Tooltip formatter={(v: number) => money(v)} contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="Faturamento" stroke="rgb(var(--accent))" strokeWidth={2.5} fill="url(#gFat)" />
                <Area type="monotone" dataKey="Lucro" stroke="rgb(var(--ok))" strokeWidth={2.5} fill="url(#gLuc)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-4 sm:p-5">
          <h2 className="font-bold">Estoque por material</h2>
          <p className="mb-2 text-xs text-muted">{grams(stockG)} no total</p>
          {byMaterial.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">Sem carretéis cadastrados.</p>
          ) : (
            <>
              <div className="relative h-40">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={byMaterial} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} paddingAngle={3} stroke="none">
                      {byMaterial.map((_, i) => (
                        <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => grams(v)} contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-extrabold">{byMaterial.length}</span>
                  <span className="text-[10px] uppercase text-muted">materiais</span>
                </div>
              </div>
              <div className="mt-2 space-y-1.5">
                {byMaterial.slice(0, 5).map((m, i) => (
                  <div key={m.name} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                      {m.name}
                    </span>
                    <span className="font-semibold">{grams(m.value)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ===== Últimas impressões ===== */}
      {recent.length > 0 && (
        <div>
          <SectionTitle title="Últimas impressões" href="/jobs" />
          <div className="card divide-y divide-line">
            {recent.map((j) => {
              const g = j.usage.reduce((a, u) => a + Number(u.grams || 0), 0);
              const pr = printers.rows.find((p) => p.id === j.printer_id);
              const tone = j.status === 'done' ? 'bg-ok/15 text-ok' : j.status === 'failed' ? 'bg-bad/15 text-bad' : 'bg-warn/15 text-warn';
              return (
                <Link key={j.id} href="/jobs" className="flex items-center gap-3 px-4 py-3 transition hover:bg-card2/50">
                  <span className={clsx('icon-tile h-9 w-9', tone)}>
                    <ScrollText size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{j.name || `Impressão #${j.id}`}</div>
                    <div className="text-xs text-muted">
                      {dateTime(j.started_at)} · {pr?.name ?? '—'} · {duration(j.duration_min)}
                    </div>
                  </div>
                  <div className="text-right text-sm">
                    <div className="font-bold">{j.status === 'review' ? 'revisar' : grams(g)}</div>
                    <div className="text-xs text-muted">{money(j.cost)}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SectionTitle({ title, href }: { title: string; href: string }) {
  return (
    <div className="mb-2.5 flex items-center justify-between">
      <h2 className="font-bold">{title}</h2>
      <Link href={href} className="text-xs font-semibold text-muted hover:text-fg">
        ver tudo →
      </Link>
    </div>
  );
}
