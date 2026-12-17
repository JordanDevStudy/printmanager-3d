'use client';
import { useEffect, useState } from 'react';
import { adjustStock, saveRow } from '@/lib/data';
import { money, todayISO } from '@/lib/format';
import { CHANNELS, channelFees } from '@/lib/pricing';
import type { Product, Sale } from '@/lib/types';
import { Field, Modal, NumInput, useToast } from './ui';

export function SaleForm({
  sale,
  products,
  onClose,
  onSaved,
}: {
  sale: Partial<Sale> | null;
  products: Product[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<Partial<Sale>>({});
  const [deduct, setDeduct] = useState(true);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Sale>) => setF((o) => ({ ...o, ...p }));

  useEffect(() => {
    if (!sale) return;
    const base: Partial<Sale> = { date: todayISO(), qty: 1, fees: 0, shipping: 0, channel: 'Venda direta', ...sale };
    const prod = products.find((p) => p.id === base.product_id);
    if (prod && !sale.id) {
      base.unit_price = base.unit_price ?? prod.price;
      base.unit_cost = base.unit_cost ?? prod.unit_cost;
      base.description = base.description ?? prod.name;
    }
    setF(base);
    setDeduct(true);
  }, [sale, products]);

  function calcFees(p: Partial<Sale>) {
    const c = channelFees(p.channel, Number(p.unit_price ?? 0));
    if (!c) return p.fees ?? 0;
    const gross = Number(p.unit_price ?? 0) * Number(p.qty ?? 1);
    return Math.round(((gross * c.fee_pct) / 100 + c.fixed_fee * Number(p.qty ?? 1)) * 100) / 100;
  }

  function update(p: Partial<Sale>) {
    const next = { ...f, ...p };
    if ('channel' in p || 'unit_price' in p || 'qty' in p) next.fees = calcFees(next);
    setF(next);
  }

  function pickProduct(id: number | null) {
    const prod = products.find((p) => p.id === id);
    update({ product_id: id, unit_price: prod?.price ?? f.unit_price, unit_cost: prod?.unit_cost ?? 0, description: prod?.name ?? f.description });
  }

  async function submit() {
    if (!f.product_id && !f.description?.trim()) return toast('Escolha um produto ou descreva a venda', 'bad');
    setBusy(true);
    try {
      await saveRow('sales', f);
      if (!f.id && f.product_id && deduct) await adjustStock(f.product_id, -(f.qty ?? 1));
      toast('Venda registrada');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    setBusy(false);
  }

  const gross = Number(f.unit_price ?? 0) * Number(f.qty ?? 1);
  const profit = gross - Number(f.fees ?? 0) - Number(f.shipping ?? 0) - Number(f.unit_cost ?? 0) * Number(f.qty ?? 1);
  const prod = products.find((p) => p.id === f.product_id);

  return (
    <Modal
      open={!!sale}
      onClose={onClose}
      title={f.id ? 'Editar venda' : 'Registrar venda'}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy}>
            Salvar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Produto" className="col-span-2">
          <select className="input" value={f.product_id ?? ''} onChange={(e) => pickProduct(e.target.value ? Number(e.target.value) : null)}>
            <option value="">— Venda avulsa / sob encomenda —</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · estoque {p.stock_qty}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Descrição" className="col-span-2">
          <input className="input" value={f.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Data">
          <input className="input" type="date" value={f.date ?? ''} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        <Field label="Quantidade">
          <NumInput value={f.qty} onChange={(v) => update({ qty: Math.max(1, Math.round(v ?? 1)) })} />
        </Field>
        <Field label="Preço unitário">
          <NumInput value={f.unit_price} onChange={(v) => update({ unit_price: v ?? 0 })} suffix="R$" />
        </Field>
        <Field label="Custo unitário" hint="Vem da calculadora do produto">
          <NumInput value={f.unit_cost} onChange={(v) => set({ unit_cost: v ?? 0 })} suffix="R$" />
        </Field>
        <Field label="Canal">
          <select className="input" value={f.channel ?? ''} onChange={(e) => update({ channel: e.target.value })}>
            {CHANNELS.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
            <option value="Outro">Outro</option>
          </select>
        </Field>
        <Field label="Taxas totais">
          <NumInput value={f.fees} onChange={(v) => set({ fees: v ?? 0 })} suffix="R$" />
        </Field>
        <Field label="Frete pago por você">
          <NumInput value={f.shipping} onChange={(v) => set({ shipping: v ?? 0 })} suffix="R$" />
        </Field>
        <Field label="Cliente">
          <input className="input" value={f.customer ?? ''} onChange={(e) => set({ customer: e.target.value })} />
        </Field>
        <Field label="Observações" className="col-span-2">
          <textarea className="input" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        {!f.id && prod && (
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={deduct} onChange={(e) => setDeduct(e.target.checked)} /> Dar baixa no estoque do produto ({prod.stock_qty} em estoque)
          </label>
        )}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-card2 p-3 text-sm">
        <span className="text-muted">Total recebido</span>
        <span className="text-right font-semibold">{money(gross)}</span>
        <span className="text-muted">Lucro da venda</span>
        <span className={`text-right font-semibold ${profit < 0 ? 'text-bad' : 'text-ok'}`}>{money(profit)}</span>
      </div>
    </Modal>
  );
}
