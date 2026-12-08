'use client';
import { clsx } from 'clsx';
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Package, Plus, Send, ShoppingBag, Trash2, Wrench, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import { ColorDot, Empty, Field, Loading, Modal, NumInput, PageHeader, useToast } from '@/components/ui';
import { deleteRow, saveRow, useRows } from '@/lib/data';
import { grams, money, pct, todayISO } from '@/lib/format';
import { CANCELLED, STAGES, customItemPricing, dueInfo, nextStage, orderFilamentNeeds, orderTotals, prevStage, stageOf, whatsappQuote } from '@/lib/orders';
import { CHANNELS } from '@/lib/pricing';
import { useQuickAction } from '@/lib/quick';
import { FILAMENT_SELECT, filamentLabel, remaining } from '@/lib/spool';
import { supabase } from '@/lib/supabase';
import type { Filament, Order, OrderItem, OrderStatus, Printer, Product, Spool } from '@/lib/types';

export default function OrdersPage() {
  const toast = useToast();
  const orders = useRows<Order>('orders', '*', { column: 'due_date', ascending: true });
  const products = useRows<Product>('products', '*', { column: 'name', ascending: true });
  const filaments = useRows<Filament>('filaments', FILAMENT_SELECT, { column: 'material', ascending: true });
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });
  const spools = useRows<Spool>('spools', 'id, filament_id, initial_weight, used_weight, archived');
  const [editing, setEditing] = useState<Partial<Order> | null>(null);
  const [mobileStage, setMobileStage] = useState<OrderStatus>('quote');
  const [showCancelled, setShowCancelled] = useState(false);

  const newOrder = () => setEditing({ status: 'quote', channel: 'Venda direta', items: [], shipping: 0 });
  useQuickAction('#new', newOrder);

  const byStage = (s: OrderStatus) =>
    orders.rows
      .filter((o) => o.status === s)
      .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'));

  const open = orders.rows.filter((o) => !['delivered', 'cancelled'].includes(o.status));
  const late = open.filter((o) => (dueInfo(o.due_date, o.status)?.days ?? 1) < 0).length;
  const openValue = open.filter((o) => o.status !== 'quote').reduce((a, o) => a + Number(o.total), 0);

  async function moveTo(o: Order, status: OrderStatus) {
    try {
      let sale_id = o.sale_id;
      if (status === 'delivered' && !sale_id) {
        const { data, error } = await supabase
          .from('sales')
          .insert({
            date: todayISO(),
            description: `Pedido #${o.id} · ${o.title || o.customer}`,
            qty: 1,
            unit_price: o.total,
            unit_cost: o.cost,
            fees: o.fees,
            shipping: o.shipping,
            channel: o.channel,
            customer: o.customer,
          })
          .select('id')
          .single();
        if (error) throw new Error(error.message);
        sale_id = data.id;
        toast('Pedido entregue — venda lançada no Financeiro');
      } else if (status !== 'delivered' && sale_id) {
        await deleteRow('sales', sale_id);
        sale_id = null;
        toast('Venda do pedido removida do Financeiro');
      }
      await saveRow('orders', { id: o.id, status, sale_id, updated_at: new Date().toISOString() });
      orders.reload();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  return (
    <>
      <PageHeader
        title="Pedidos"
        subtitle={`${open.length} em aberto · ${money(openValue)} a receber${late ? ` · ${late} atrasado(s)` : ''}`}
        actions={
          <button className="btn-primary" onClick={newOrder}>
            <Plus size={16} /> Novo pedido
          </button>
        }
      />

      <FilamentNeeds orders={orders.rows} products={products.rows} filaments={filaments.rows} spools={spools.rows} />

      {orders.loading ? (
        <Loading />
      ) : orders.rows.length === 0 ? (
        <Empty
          icon={<ClipboardList />}
          title="Nenhum pedido ainda"
          text="Crie um orçamento, envie pelo WhatsApp e acompanhe até a entrega. Quando chegar em Entregue, a venda entra sozinha no Financeiro."
          action={
            <button className="btn-primary" onClick={newOrder}>
              <Plus size={16} /> Criar primeiro pedido
            </button>
          }
        />
      ) : (
        <>
          {/* Celular: uma etapa por vez */}
          <div className="md:hidden">
            <div className="no-scrollbar -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
              {STAGES.map((s) => (
                <button
                  key={s.key}
                  onClick={() => setMobileStage(s.key)}
                  className={clsx('chip shrink-0 px-3 py-1.5 text-sm', mobileStage === s.key ? 'bg-accent text-white' : 'bg-card2 text-muted')}
                >
                  {s.label} <span className="opacity-70">{byStage(s.key).length}</span>
                </button>
              ))}
            </div>
            <div className="space-y-2.5">
              {byStage(mobileStage).map((o) => (
                <OrderCard key={o.id} o={o} onOpen={() => setEditing(o)} onMove={moveTo} />
              ))}
              {byStage(mobileStage).length === 0 && <p className="py-8 text-center text-sm text-muted">Nada nesta etapa.</p>}
            </div>
          </div>

          {/* Desktop: quadro */}
          <div className="-mx-8 hidden overflow-x-auto px-8 pb-4 md:block">
            <div className="flex gap-3">
              {STAGES.map((s) => {
                const list = byStage(s.key);
                return (
                  <div key={s.key} className="w-64 shrink-0">
                    <div className="mb-2 flex items-center gap-2 px-1 text-sm font-bold">
                      <span className={clsx('h-2.5 w-2.5 rounded-full', s.dot)} />
                      {s.label}
                      <span className="text-muted">{list.length}</span>
                    </div>
                    <div className="min-h-[120px] space-y-2.5 rounded-2xl bg-card2/40 p-2">
                      {list.map((o) => (
                        <OrderCard key={o.id} o={o} onOpen={() => setEditing(o)} onMove={moveTo} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {orders.rows.some((o) => o.status === 'cancelled') && (
            <div className="mt-6">
              <button className="flex items-center gap-1 text-sm font-semibold text-muted" onClick={() => setShowCancelled(!showCancelled)}>
                <ChevronDown size={16} className={clsx('transition', showCancelled && 'rotate-180')} /> Cancelados ({byStage('cancelled').length})
              </button>
              {showCancelled && (
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {byStage('cancelled').map((o) => (
                    <OrderCard key={o.id} o={o} onOpen={() => setEditing(o)} onMove={moveTo} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <OrderForm
        order={editing}
        onClose={() => setEditing(null)}
        onSaved={orders.reload}
        onMove={moveTo}
        products={products.rows}
        filaments={filaments.rows}
        printers={printers.rows}
        spools={spools.rows}
      />
    </>
  );
}

// ---------------------------------------------------------------------
function OrderCard({ o, onOpen, onMove }: { o: Order; onOpen: () => void; onMove: (o: Order, s: OrderStatus) => void }) {
  const due = dueInfo(o.due_date, o.status);
  const t = orderTotals(o);
  const prev = prevStage(o.status);
  const next = nextStage(o.status);
  const pieces = o.items.reduce((a, i) => a + Number(i.qty || 0), 0);
  return (
    <div className="card card-hover p-3">
      <button className="block w-full text-left" onClick={onOpen}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-muted">#{o.id} · {o.channel}</div>
            <div className="truncate font-bold">{o.customer}</div>
            {o.title && <div className="truncate text-xs text-muted">{o.title}</div>}
          </div>
          {due && <span className={clsx('chip shrink-0', due.cls)}>{due.text}</span>}
        </div>
        <div className="mt-2 flex items-end justify-between">
          <span className="text-xs text-muted">{pieces} peça(s)</span>
          <div className="text-right">
            <div className="font-extrabold">{money(o.total)}</div>
            <div className={clsx('text-[11px] font-semibold', t.profit < 0 ? 'text-bad' : 'text-ok')}>lucro {money(t.profit)}</div>
          </div>
        </div>
      </button>
      {o.status !== 'cancelled' && (
        <div className="mt-2 flex gap-1.5 border-t border-line pt-2">
          <button className="btn-icon h-8 w-8 border border-line" disabled={!prev} onClick={() => prev && onMove(o, prev)} title="Voltar etapa">
            <ChevronLeft size={16} />
          </button>
          {next && (
            <button className="btn flex-1 py-1 text-xs" onClick={() => onMove(o, next)}>
              {stageOf(next).label} <ChevronRight size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
function FilamentNeeds({ orders, products, filaments, spools }: { orders: Order[]; products: Product[]; filaments: Filament[]; spools: Spool[] }) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => {
    const need = new Map<number, number>();
    for (const o of orders.filter((x) => x.status === 'approved' || x.status === 'printing')) {
      for (const [fid, g] of orderFilamentNeeds(o, products)) need.set(fid, (need.get(fid) ?? 0) + g);
    }
    return Array.from(need.entries())
      .map(([fid, g]) => {
        const stock = spools.filter((s) => s.filament_id === fid && !s.archived).reduce((a, s) => a + remaining(s), 0);
        return { fil: filaments.find((f) => f.id === fid), need: g, stock, missing: Math.max(0, g - stock) };
      })
      .sort((a, b) => b.missing - a.missing);
  }, [orders, products, filaments, spools]);

  if (rows.length === 0) return null;
  const missing = rows.filter((r) => r.missing > 0);
  return (
    <div className={clsx('card mb-5 overflow-hidden', missing.length && 'border-bad/40')}>
      <button className="flex w-full items-center gap-3 p-3.5 text-left" onClick={() => setOpen(!open)}>
        <span className={clsx('icon-tile h-9 w-9', missing.length ? 'bg-bad/15 text-bad' : 'bg-ok/15 text-ok')}>
          {missing.length ? <AlertTriangle size={18} /> : <ShoppingBag size={18} />}
        </span>
        <span className="flex-1 text-sm">
          <b>Filamento para os pedidos aprovados</b>
          <span className="block text-xs text-muted">
            {missing.length ? `Falta filamento em ${missing.length} cor(es) — veja a lista de compras` : 'Tem estoque para tudo que está aprovado ou imprimindo'}
          </span>
        </span>
        <ChevronDown size={18} className={clsx('text-muted transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="divide-y divide-line border-t border-line">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <ColorDot hex={r.fil?.color_hex} multi={r.fil?.multi_color_hexes} size={22} />
              <span className="min-w-0 flex-1 truncate">{r.fil ? filamentLabel(r.fil) : 'Filamento removido'}</span>
              <span className="text-right text-xs text-muted">
                precisa {grams(r.need)} · tem {grams(r.stock)}
              </span>
              <span className={clsx('shrink-0 whitespace-nowrap text-right font-bold', r.missing ? 'text-bad' : 'text-ok')}>{r.missing ? `comprar ${grams(r.missing)}` : 'ok'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
function OrderForm({
  order,
  onClose,
  onSaved,
  onMove,
  products,
  filaments,
  printers,
  spools,
}: {
  order: Partial<Order> | null;
  onClose: () => void;
  onSaved: () => void;
  onMove: (o: Order, s: OrderStatus) => Promise<void>;
  products: Product[];
  filaments: Filament[];
  printers: Printer[];
  spools: Spool[];
}) {
  const toast = useToast();
  const { settings } = useApp();
  const [f, setF] = useState<Partial<Order>>({});
  const [busy, setBusy] = useState(false);
  const [loadedFor, setLoadedFor] = useState<Partial<Order> | null>(null);

  if (order !== loadedFor) {
    setLoadedFor(order);
    if (order) setF({ ...order, items: (order.items ?? []).map((i) => ({ ...i })) });
  }

  const items = f.items ?? [];
  const ctx = { settings, filaments, printers, channel: f.channel ?? null };

  function reprice(it: OrderItem, channel = f.channel ?? null): OrderItem {
    if (it.kind !== 'custom') return it;
    const p = customItemPricing(it, { ...ctx, channel });
    return { ...it, unit_cost: p.unitCost, unit_price: it.auto_price !== false ? Math.ceil(p.suggested) : it.unit_price };
  }

  const setItems = (list: OrderItem[]) => setF((o) => ({ ...o, items: list }));
  const setItem = (i: number, patch: Partial<OrderItem>) => setItems(items.map((it, k) => (k === i ? reprice({ ...it, ...patch }) : it)));

  function addProduct(id: number) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    setItems([...items, { kind: 'product', product_id: p.id, name: p.name, qty: 1, unit_price: Number(p.price), unit_cost: Number(p.unit_cost) }]);
  }
  function addCustom() {
    setItems([
      ...items,
      reprice({ kind: 'custom', product_id: null, name: 'Peça sob medida', qty: 1, unit_price: 0, unit_cost: 0, grams: 50, print_min: 120, filament_id: null, printer_id: printers[0]?.id ?? null, post_min: 10, extras: 0, auto_price: true }),
    ]);
  }

  function changeChannel(channel: string) {
    setF((o) => ({ ...o, channel, items: (o.items ?? []).map((it) => reprice(it, channel)) }));
  }

  const t = orderTotals({ items, channel: f.channel ?? null, shipping: Number(f.shipping || 0) });

  async function submit(close = true) {
    if (!f.customer?.trim()) {
      toast('Informe o nome do cliente', 'bad');
      return null;
    }
    setBusy(true);
    try {
      const row = await saveRow('orders', {
        ...f,
        customer: f.customer.trim(),
        items,
        total: Math.round(t.total * 100) / 100,
        cost: Math.round(t.cost * 100) / 100,
        fees: t.fees,
        shipping: Number(f.shipping || 0),
        due_date: f.due_date || null,
        updated_at: new Date().toISOString(),
      });
      // se já estava entregue, mantém a venda do Financeiro com os valores novos
      if (row.sale_id) {
        await saveRow('sales', { id: row.sale_id, unit_price: row.total, unit_cost: row.cost, fees: row.fees, shipping: row.shipping, channel: row.channel, customer: row.customer });
      }
      onSaved();
      if (close) {
        toast('Pedido salvo');
        onClose();
      } else setF((o) => ({ ...o, id: row.id }));
      setBusy(false);
      return row as Order;
    } catch (e: any) {
      toast(e.message, 'bad');
      setBusy(false);
      return null;
    }
  }

  async function sendQuote() {
    const saved = await submit(false);
    if (!saved) return;
    const text = whatsappQuote({ ...saved, items }, settings.business_name);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Orçamento copiado — cole no WhatsApp');
      }
    } catch {
      await navigator.clipboard.writeText(text).catch(() => {});
      toast('Orçamento copiado — cole no WhatsApp');
    }
  }

  async function remove() {
    if (!f.id || !confirm(`Excluir o pedido #${f.id}?${f.sale_id ? ' A venda lançada no Financeiro também será removida.' : ''}`)) return;
    if (f.sale_id) await deleteRow('sales', f.sale_id);
    await deleteRow('orders', f.id);
    onSaved();
    onClose();
  }

  async function changeStatus(s: OrderStatus) {
    if (!f.id) return setF((o) => ({ ...o, status: s }));
    const saved = await submit(false);
    if (saved) {
      await onMove({ ...saved }, s);
      setF((o) => ({ ...o, status: s }));
    }
  }

  const stockOf = (fid?: number | null) => spools.filter((s) => s.filament_id === fid && !s.archived).reduce((a, s) => a + remaining(s), 0);

  return (
    <Modal
      open={!!order}
      onClose={onClose}
      title={f.id ? `Pedido #${f.id}` : 'Novo pedido'}
      wide
      footer={
        <>
          {f.id && (
            <button className="btn-icon mr-auto hover:text-bad" onClick={remove} title="Excluir pedido">
              <Trash2 size={17} />
            </button>
          )}
          <button className="btn" onClick={sendQuote} disabled={busy || items.length === 0}>
            <Send size={16} /> <span className="hidden sm:inline">Enviar orçamento</span>
            <span className="sm:hidden">Orçamento</span>
          </button>
          <button className="btn-primary" onClick={() => submit()} disabled={busy}>
            Salvar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Cliente" className="col-span-2">
          <input className="input" value={f.customer ?? ''} onChange={(e) => setF({ ...f, customer: e.target.value })} placeholder="Nome do cliente" autoFocus={!f.id} />
        </Field>
        <Field label="Prazo de entrega" className="col-span-2 sm:col-span-1">
          <input className="input" type="date" value={f.due_date ?? ''} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
        </Field>
        <Field label="Etapa" className="col-span-2 sm:col-span-1">
          <select className="input" value={f.status} onChange={(e) => changeStatus(e.target.value as OrderStatus)}>
            {[...STAGES, CANCELLED].map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Descrição (opcional)" className="col-span-2">
          <input className="input" value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ex: Lembrancinhas de aniversário" />
        </Field>
        <Field label="Canal" className="col-span-2">
          <select className="input" value={f.channel ?? ''} onChange={(e) => changeChannel(e.target.value)}>
            {CHANNELS.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        </Field>
      </div>

      {/* Itens */}
      <div className="mt-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold">Itens</span>
          <div className="flex flex-wrap gap-2">
            <select className="input w-auto py-1.5 text-xs" value="" onChange={(e) => e.target.value && addProduct(Number(e.target.value))}>
              <option value="">+ Produto do catálogo</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {money(p.price)}
                </option>
              ))}
            </select>
            <button className="btn px-2.5 py-1.5 text-xs" onClick={addCustom}>
              <Wrench size={14} /> Peça sob medida
            </button>
          </div>
        </div>
        {items.length === 0 && <p className="rounded-xl bg-card2 p-3 text-sm text-muted">Adicione um produto do catálogo ou uma peça sob medida (com o tempo e os gramas do fatiador).</p>}
        <div className="space-y-2.5">
          {items.map((it, i) => (
            <div key={i} className="rounded-2xl border border-line bg-bg/40 p-3">
              <div className="flex items-center gap-2">
                <span className={clsx('icon-tile h-8 w-8', it.kind === 'product' ? 'bg-ok/15 text-ok' : 'bg-violet/15 text-violet')}>
                  {it.kind === 'product' ? <Package size={15} /> : <Wrench size={15} />}
                </span>
                <input className="input min-w-0 flex-1 py-1.5" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                <button className="btn-icon" onClick={() => setItems(items.filter((_, k) => k !== i))}>
                  <X size={16} />
                </button>
              </div>

              {it.kind === 'custom' && (
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Field label="Filamento" className="col-span-2">
                    <select className="input py-1.5" value={it.filament_id ?? ''} onChange={(e) => setItem(i, { filament_id: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">Genérico (R$ 100/kg)</option>
                      {filaments.map((fl) => (
                        <option key={fl.id} value={fl.id}>
                          {filamentLabel(fl)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Impressora" className="col-span-2">
                    <select className="input py-1.5" value={it.printer_id ?? ''} onChange={(e) => setItem(i, { printer_id: e.target.value ? Number(e.target.value) : null })}>
                      {printers.length === 0 && <option value="">Padrão</option>}
                      {printers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Gramas (por peça)">
                    <NumInput value={it.grams} onChange={(v) => setItem(i, { grams: v ?? 0 })} suffix="g" />
                  </Field>
                  <Field label="Tempo (por peça)">
                    <NumInput value={it.print_min} onChange={(v) => setItem(i, { print_min: Math.round(v ?? 0) })} suffix="min" />
                  </Field>
                  <Field label="Acabamento">
                    <NumInput value={it.post_min} onChange={(v) => setItem(i, { post_min: v ?? 0 })} suffix="min" />
                  </Field>
                  <Field label="Extras">
                    <NumInput value={it.extras} onChange={(v) => setItem(i, { extras: v ?? 0 })} suffix="R$" />
                  </Field>
                  {it.filament_id && stockOf(it.filament_id) < Number(it.grams || 0) * it.qty && (
                    <p className="col-span-2 flex items-center gap-1 text-xs font-semibold text-bad sm:col-span-4">
                      <AlertTriangle size={13} /> Estoque desta cor: {grams(stockOf(it.filament_id))} — não dá para {it.qty} peça(s)
                    </p>
                  )}
                </div>
              )}

              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <Field label="Qtd.">
                  <NumInput value={it.qty} onChange={(v) => setItem(i, { qty: Math.max(1, Math.round(v ?? 1)) })} />
                </Field>
                <Field label="Preço unit." hint={it.kind === 'custom' ? (it.auto_price !== false ? 'sugerido' : 'manual') : undefined}>
                  <NumInput value={it.unit_price} onChange={(v) => setItem(i, { unit_price: v ?? 0, auto_price: false })} suffix="R$" />
                </Field>
                <Field label="Custo unit.">
                  <div className="input bg-card2/60 py-2 text-muted">{money(it.unit_cost)}</div>
                </Field>
              </div>
              {it.kind === 'custom' && it.auto_price === false && (
                <button className="mt-1 text-xs font-semibold text-accent" onClick={() => setItem(i, { auto_price: true })}>
                  Voltar ao preço sugerido
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="Frete pago por você">
          <NumInput value={f.shipping} onChange={(v) => setF({ ...f, shipping: v ?? 0 })} suffix="R$" />
        </Field>
        <Field label="Observações" className="col-span-2 sm:col-span-1">
          <input className="input" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Cor, tamanho, personalização…" />
        </Field>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl bg-card2 p-4 text-sm sm:grid-cols-4">
        <div>
          <div className="text-xs text-muted">Cliente paga</div>
          <div className="text-lg font-extrabold">{money(t.total)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">Custo de produção</div>
          <div className="font-bold">{money(t.cost)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">Taxas + frete</div>
          <div className="font-bold">{money(t.fees + Number(f.shipping || 0))}</div>
        </div>
        <div>
          <div className="text-xs text-muted">Seu lucro</div>
          <div className={clsx('text-lg font-extrabold', t.profit < 0 ? 'text-bad' : 'text-ok')}>
            {money(t.profit)} <span className="text-xs font-semibold text-muted">{pct(t.margin)}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
