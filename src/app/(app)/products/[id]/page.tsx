'use client';
import { ArrowLeft, Save } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import { PricingForm } from '@/components/PricingForm';
import { Field, Loading, NumInput, useToast } from '@/components/ui';
import { saveRow, useRows } from '@/lib/data';
import { compute, defaultCalc, mergeCalc } from '@/lib/pricing';
import { FILAMENT_SELECT } from '@/lib/spool';
import { supabase } from '@/lib/supabase';
import type { CalcInput, Filament, Printer, Product, Spool } from '@/lib/types';

export default function ProductEditor() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new';
  const router = useRouter();
  const toast = useToast();
  const { settings } = useApp();
  const filaments = useRows<Filament>('filaments', FILAMENT_SELECT, { column: 'material', ascending: true });
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });
  const spools = useRows<Spool>('spools', '*');
  const [p, setP] = useState<Partial<Product> | null>(null);
  const [calc, setCalc] = useState<CalcInput | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (printers.loading) return;
    (async () => {
      if (isNew) {
        setP({ name: '', stock_qty: 0, active: true });
        setCalc(defaultCalc(settings, printers.rows[0]));
      } else {
        const { data } = await supabase.from('products').select('*').eq('id', Number(id)).maybeSingle();
        if (!data) return router.replace('/products');
        setP(data);
        setCalc(mergeCalc(defaultCalc(settings, printers.rows[0]), data.calc));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, printers.loading]);

  if (!p || !calc) return <Loading />;
  const set = (x: Partial<Product>) => setP((o) => ({ ...o, ...x }));

  async function save() {
    if (!p?.name?.trim()) return toast('Informe o nome do produto', 'bad');
    setBusy(true);
    const r = compute(calc!);
    try {
      const row = await saveRow('products', { ...p, calc, price: Math.round(r.price * 100) / 100, unit_cost: r.unitCost });
      toast('Produto salvo');
      if (isNew) router.replace(`/products/${row.id}`);
      else setP(row);
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    setBusy(false);
  }

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link href="/products" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
          <ArrowLeft size={16} /> Produtos
        </Link>
        <button className="btn-primary" onClick={save} disabled={busy}>
          <Save size={16} /> Salvar produto
        </button>
      </div>
      <div className="card mb-4 grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        <Field label="Nome do produto" className="col-span-2">
          <input className="input" value={p.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder="Ex: Suporte de headset" />
        </Field>
        <Field label="SKU / código">
          <input className="input" value={p.sku ?? ''} onChange={(e) => set({ sku: e.target.value })} />
        </Field>
        <Field label="Estoque (peças prontas)">
          <NumInput value={p.stock_qty} onChange={(v) => set({ stock_qty: Math.round(v ?? 0) })} suffix="un" />
        </Field>
        <Field label="URL da imagem" className="col-span-2">
          <input className="input" value={p.image_url ?? ''} onChange={(e) => set({ image_url: e.target.value })} placeholder="https://…" />
        </Field>
        <Field label="Descrição / link do modelo" className="col-span-2">
          <input className="input" value={p.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
        </Field>
      </div>
      <PricingForm calc={calc} onChange={setCalc} filaments={filaments.rows} printers={printers.rows} spools={spools.rows} />
    </>
  );
}
