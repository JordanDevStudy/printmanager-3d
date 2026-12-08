'use client';
import { clsx } from 'clsx';
import { Copy, Package, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { SaleForm } from '@/components/SaleForm';
import { Empty, Loading, PageHeader, useToast } from '@/components/ui';
import { deleteRow, saveRow, useRows } from '@/lib/data';
import { money, pct } from '@/lib/format';
import { compute, defaultCalc, mergeCalc } from '@/lib/pricing';
import type { Product, Sale } from '@/lib/types';

export default function ProductsPage() {
  const toast = useToast();
  const products = useRows<Product>('products', '*', { column: 'name', ascending: true });
  const [q, setQ] = useState('');
  const [sale, setSale] = useState<Partial<Sale> | null>(null);

  const list = products.rows.filter((p) => `${p.name} ${p.sku ?? ''}`.toLowerCase().includes(q.toLowerCase()));

  async function duplicate(p: Product) {
    const { id, created_at, ...rest } = p;
    await saveRow('products', { ...rest, name: `${p.name} (cópia)`, stock_qty: 0 });
    products.reload();
  }

  async function remove(p: Product) {
    if (!confirm(`Excluir "${p.name}"? As vendas registradas continuam no histórico.`)) return;
    try {
      await deleteRow('products', p.id);
      products.reload();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  return (
    <>
      <PageHeader
        title="Produtos"
        subtitle="Catálogo com custo, preço, margem e estoque de peças prontas"
        actions={
          <Link href="/products/new" className="btn-primary">
            <Plus size={16} /> Novo produto
          </Link>
        }
      />
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input className="input pl-9" placeholder="Buscar produto ou SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {products.loading ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty
          icon={<Package size={40} />}
          title="Nenhum produto"
          text="Crie produtos pela calculadora para ter custo e preço sempre à mão."
          action={
            <Link href="/products/new" className="btn-primary">
              <Plus size={16} /> Criar produto
            </Link>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const price = Number(p.price || 0);
            const r = compute({ ...mergeCalc(defaultCalc(), p.calc), price_override: price || null });
            const profit = r.profit;
            const margin = r.margin;
            return (
              <div key={p.id} className={clsx('card card-hover flex flex-col overflow-hidden', !p.active && 'opacity-60')}>
                <Link href={`/products/${p.id}`} className="flex gap-3 p-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-card2">
                    {p.image_url ? <img src={p.image_url} alt="" className="h-full w-full object-cover" /> : <Package className="text-muted" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{p.name}</div>
                    {p.sku && <div className="text-xs text-muted">SKU {p.sku}</div>}
                    <div className="mt-1 text-xl font-bold">{money(price)}</div>
                  </div>
                </Link>
                <div className="grid grid-cols-3 border-t border-line text-center text-xs">
                  <div className="p-2">
                    <div className="text-muted">Custo</div>
                    <div className="font-semibold">{money(p.unit_cost)}</div>
                  </div>
                  <div className="border-x border-line p-2">
                    <div className="text-muted">Lucro</div>
                    <div className={clsx('font-semibold', profit < 0 ? 'text-bad' : 'text-ok')}>
                      {money(profit)} <span className="text-muted">({pct(margin)})</span>
                    </div>
                  </div>
                  <div className="p-2">
                    <div className="text-muted">Estoque</div>
                    <div className={clsx('font-semibold', p.stock_qty <= 0 && 'text-warn')}>{p.stock_qty}</div>
                  </div>
                </div>
                <div className="flex gap-1 border-t border-line p-2">
                  <button className="btn flex-1 py-1.5" onClick={() => setSale({ product_id: p.id })}>
                    <ShoppingCart size={15} /> Vender
                  </button>
                  <button className="btn-icon" title="Duplicar" onClick={() => duplicate(p)}>
                    <Copy size={16} />
                  </button>
                  <button className="btn-icon hover:text-bad" title="Excluir" onClick={() => remove(p)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <SaleForm sale={sale} products={products.rows} onClose={() => setSale(null)} onSaved={products.reload} />
    </>
  );
}
