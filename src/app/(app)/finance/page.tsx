'use client';
import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Bar as RBar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SaleForm } from '@/components/SaleForm';
import { Empty, Field, Loading, Modal, NumInput, PageHeader, Stat, Tabs, useToast } from '@/components/ui';
import { adjustStock, deleteRow, saveRow, useRows } from '@/lib/data';
import { date, money, monthKey, monthLabel, todayISO } from '@/lib/format';
import { saleTotals } from '@/lib/pricing';
import { useQuickAction } from '@/lib/quick';
import type { Expense, PrintJob, Product, Sale } from '@/lib/types';

const CATS = ['Filamento', 'Energia', 'Peças / manutenção', 'Embalagem', 'Frete', 'Marketing', 'Software / assinaturas', 'Impostos', 'Aluguel', 'Equipamento', 'Outros'];

function shiftMonth(key: string, d: number) {
  const [y, m] = key.split('-').map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export default function FinancePage() {
  const toast = useToast();
  const sales = useRows<Sale>('sales', '*', { column: 'date', ascending: false });
  const expenses = useRows<Expense>('expenses', '*', { column: 'date', ascending: false });
  const products = useRows<Product>('products', '*', { column: 'name', ascending: true });
  const jobs = useRows<PrintJob>('print_jobs', 'id, cost, started_at, status');
  const [tab, setTab] = useState<'summary' | 'sales' | 'expenses'>('summary');
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [sale, setSale] = useState<Partial<Sale> | null>(null);
  const [expense, setExpense] = useState<Partial<Expense> | null>(null);

  useQuickAction('#sale', () => setSale({}));
  useQuickAction('#expense', () => setExpense({ date: todayISO(), category: 'Outros', amount: 0 }));

  const mSales = sales.rows.filter((s) => monthKey(s.date) === month);
  const mExp = expenses.rows.filter((e) => monthKey(e.date) === month);
  const tot = mSales.reduce(
    (a, s) => {
      const t = saleTotals(s);
      return { gross: a.gross + t.gross, cost: a.cost + t.cost, fees: a.fees + t.fees, profit: a.profit + t.profit, qty: a.qty + Number(s.qty) };
    },
    { gross: 0, cost: 0, fees: 0, profit: 0, qty: 0 },
  );
  const expTotal = mExp.reduce((a, e) => a + Number(e.amount), 0);
  const failedCost = jobs.rows.filter((j) => j.status === 'failed' && j.started_at && monthKey(j.started_at) === month).reduce((a, j) => a + Number(j.cost || 0), 0);
  const net = tot.profit - expTotal - failedCost;

  const chart = useMemo(() => {
    const keys = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
    return keys.map((k) => {
      const s = sales.rows.filter((x) => monthKey(x.date) === k);
      const e = expenses.rows.filter((x) => monthKey(x.date) === k).reduce((a, x) => a + Number(x.amount), 0);
      const g = s.reduce((a, x) => a + saleTotals(x).gross, 0);
      const p = s.reduce((a, x) => a + saleTotals(x).profit, 0) - e;
      return { name: monthLabel(k), Faturamento: Math.round(g * 100) / 100, Lucro: Math.round(p * 100) / 100 };
    });
  }, [sales.rows, expenses.rows, month]);

  const byProduct = useMemo(() => {
    const m = new Map<string, { qty: number; gross: number; profit: number }>();
    for (const s of mSales) {
      const k = products.rows.find((p) => p.id === s.product_id)?.name ?? s.description ?? 'Avulso';
      const t = saleTotals(s);
      const cur = m.get(k) ?? { qty: 0, gross: 0, profit: 0 };
      m.set(k, { qty: cur.qty + Number(s.qty), gross: cur.gross + t.gross, profit: cur.profit + t.profit });
    }
    return Array.from(m.entries()).sort((a, b) => b[1].gross - a[1].gross);
  }, [mSales, products.rows]);

  async function removeSale(s: Sale) {
    if (!confirm('Excluir esta venda?')) return;
    try {
      if (s.product_id && confirm('Devolver as peças ao estoque do produto?')) await adjustStock(s.product_id, s.qty);
      await deleteRow('sales', s.id);
      sales.reload();
      products.reload();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  async function removeExpense(e: Expense) {
    if (!confirm('Excluir esta despesa?')) return;
    await deleteRow('expenses', e.id);
    expenses.reload();
  }

  const loading = sales.loading || expenses.loading;

  return (
    <>
      <PageHeader
        title="Financeiro"
        subtitle="Vendas, despesas e lucro real do negócio"
        actions={
          <>
            <button className="btn" onClick={() => setExpense({ date: todayISO(), category: 'Outros', amount: 0 })}>
              <TrendingDown size={16} /> Despesa
            </button>
            <button className="btn-primary" onClick={() => setSale({})}>
              <Plus size={16} /> Venda
            </button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'summary', label: 'Resumo' },
            { value: 'sales', label: `Vendas (${mSales.length})` },
            { value: 'expenses', label: `Despesas (${mExp.length})` },
          ]}
        />
        <div className="flex items-center gap-1 rounded-xl bg-card2 p-1">
          <button className="btn-icon h-8 w-8" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={16} />
          </button>
          <span className="w-24 text-center text-sm font-medium capitalize">{monthLabel(month)}</span>
          <button className="btn-icon h-8 w-8" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {loading ? (
        <Loading />
      ) : tab === 'summary' ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Faturamento" value={money(tot.gross)} sub={`${tot.qty} peças vendidas`} icon={<Wallet size={16} />} />
            <Stat label="Lucro das vendas" value={money(tot.profit)} sub={`Custo ${money(tot.cost)} · taxas ${money(tot.fees)}`} icon={<TrendingUp size={16} />} tone="bg-ok/15 text-ok" />
            <Stat label="Despesas" value={money(expTotal + failedCost)} sub={failedCost ? `inclui ${money(failedCost)} em falhas` : 'fixas e variáveis'} icon={<TrendingDown size={16} />} tone="bg-bad/15 text-bad" />
            <Stat
              label="Resultado do mês"
              value={<span className={net < 0 ? 'text-bad' : 'text-ok'}>{money(net)}</span>}
              sub={tot.gross ? `${((net / tot.gross) * 100).toFixed(1)}% do faturamento` : '—'}
              icon={<Wallet size={16} />}
              tone="bg-info/15 text-info"
            />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="card p-4">
              <h3 className="mb-3 text-sm font-semibold">Últimos 6 meses</h3>
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={chart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} width={50} />
                    <Tooltip
                      formatter={(v: number) => money(v)}
                      contentStyle={{ background: 'rgb(var(--card))', border: '1px solid rgb(var(--line))', borderRadius: 12 }}
                      cursor={{ fill: 'rgb(var(--card2))' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <RBar dataKey="Faturamento" fill="rgb(var(--info))" radius={[6, 6, 0, 0]} />
                    <RBar dataKey="Lucro" fill="rgb(var(--ok))" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="card p-4">
              <h3 className="mb-3 text-sm font-semibold">Mais vendidos no mês</h3>
              {byProduct.length === 0 ? (
                <p className="text-sm text-muted">Nenhuma venda neste mês.</p>
              ) : (
                <div className="space-y-2">
                  {byProduct.slice(0, 8).map(([name, v]) => (
                    <div key={name} className="flex items-center justify-between text-sm">
                      <span className="truncate">
                        <b>{v.qty}×</b> {name}
                      </span>
                      <span className="text-right">
                        {money(v.gross)} <span className="text-xs text-ok">+{money(v.profit)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : tab === 'sales' ? (
        mSales.length === 0 ? (
          <Empty title="Nenhuma venda neste mês" />
        ) : (
          <div className="card divide-y divide-line">
            {mSales.map((s) => {
              const t = saleTotals(s);
              return (
                <div key={s.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">
                      {s.qty}× {s.description || products.rows.find((p) => p.id === s.product_id)?.name || 'Venda'}
                    </div>
                    <div className="text-xs text-muted">
                      {date(s.date)} · {s.channel}
                      {s.customer ? ` · ${s.customer}` : ''}
                    </div>
                  </div>
                  <div className="text-right text-sm">
                    <div className="font-semibold">{money(t.gross)}</div>
                    <div className={clsx('text-xs', t.profit < 0 ? 'text-bad' : 'text-ok')}>lucro {money(t.profit)}</div>
                  </div>
                  <button className="btn-icon" onClick={() => setSale(s)}>
                    <Pencil size={16} />
                  </button>
                  <button className="btn-icon hover:text-bad" onClick={() => removeSale(s)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        )
      ) : mExp.length === 0 ? (
        <Empty title="Nenhuma despesa neste mês" text="Registre filamento comprado, energia, peças, embalagens, assinaturas…" />
      ) : (
        <div className="card divide-y divide-line">
          {mExp.map((e) => (
            <div key={e.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{e.description}</div>
                <div className="text-xs text-muted">
                  {date(e.date)} · {e.category}
                </div>
              </div>
              <span className="font-semibold text-bad">-{money(e.amount)}</span>
              <button className="btn-icon" onClick={() => setExpense(e)}>
                <Pencil size={16} />
              </button>
              <button className="btn-icon hover:text-bad" onClick={() => removeExpense(e)}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      <SaleForm
        sale={sale}
        products={products.rows}
        onClose={() => setSale(null)}
        onSaved={() => {
          sales.reload();
          products.reload();
        }}
      />
      <ExpenseForm expense={expense} onClose={() => setExpense(null)} onSaved={expenses.reload} />
    </>
  );
}

function ExpenseForm({ expense, onClose, onSaved }: { expense: Partial<Expense> | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<Expense>>({});
  useEffect(() => {
    if (expense) setF(expense);
  }, [expense]);
  async function submit() {
    if (!f.description?.trim()) return toast('Descreva a despesa', 'bad');
    try {
      await saveRow('expenses', f);
      toast('Despesa salva');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }
  return (
    <Modal
      open={!!expense}
      onClose={onClose}
      title={f.id ? 'Editar despesa' : 'Nova despesa'}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={submit}>
            Salvar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Descrição" className="col-span-2">
          <input className="input" value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Ex: 5 kg PLA Voolt, conta de luz…" />
        </Field>
        <Field label="Valor">
          <NumInput value={f.amount} onChange={(v) => setF({ ...f, amount: v ?? 0 })} suffix="R$" />
        </Field>
        <Field label="Data">
          <input className="input" type="date" value={f.date ?? ''} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <Field label="Categoria" className="col-span-2">
          <select className="input" value={f.category ?? 'Outros'} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {CATS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Observações" className="col-span-2">
          <textarea className="input" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
