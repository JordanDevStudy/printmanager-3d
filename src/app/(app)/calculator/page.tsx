'use client';
import { RotateCcw, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import { PricingForm } from '@/components/PricingForm';
import { Field, Modal, PageHeader, useToast } from '@/components/ui';
import { saveRow, useRows } from '@/lib/data';
import { compute, defaultCalc, mergeCalc } from '@/lib/pricing';
import { FILAMENT_SELECT } from '@/lib/spool';
import type { CalcInput, Filament, Printer, Spool } from '@/lib/types';

const KEY = 'calc-draft';

export default function CalculatorPage() {
  const toast = useToast();
  const router = useRouter();
  const { settings } = useApp();
  const filaments = useRows<Filament>('filaments', FILAMENT_SELECT, { column: 'material', ascending: true });
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });
  const spools = useRows<Spool>('spools', '*');
  const [calc, setCalc] = useState<CalcInput | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');

  useEffect(() => {
    if (printers.loading || calc) return;
    let draft: Partial<CalcInput> | null = null;
    try {
      draft = JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {}
    setCalc(mergeCalc(defaultCalc(settings, printers.rows[0]), draft));
  }, [printers.loading, printers.rows, settings, calc]);

  useEffect(() => {
    if (!calc) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(calc));
    } catch {}
  }, [calc]);

  async function saveProduct() {
    if (!calc || !name.trim()) return toast('Dê um nome ao produto', 'bad');
    const r = compute(calc);
    try {
      const p = await saveRow('products', { name: name.trim(), calc, price: Math.round(r.price * 100) / 100, unit_cost: r.unitCost, stock_qty: 0, active: true });
      toast('Produto criado');
      router.push(`/products/${p.id}`);
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  return (
    <>
      <PageHeader
        title="Calculadora de preço"
        subtitle="Custo real de cada peça, preço sugerido e lucro por canal de venda"
        actions={
          <>
            <button className="btn" onClick={() => setCalc(defaultCalc(settings, printers.rows[0]))}>
              <RotateCcw size={16} /> Limpar
            </button>
            <button className="btn-primary" onClick={() => setSaveOpen(true)}>
              <Save size={16} /> Salvar como produto
            </button>
          </>
        }
      />
      {calc && <PricingForm calc={calc} onChange={setCalc} filaments={filaments.rows} printers={printers.rows} spools={spools.rows} />}
      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Salvar como produto"
        footer={
          <>
            <button className="btn" onClick={() => setSaveOpen(false)}>
              Cancelar
            </button>
            <button className="btn-primary" onClick={saveProduct}>
              Salvar
            </button>
          </>
        }
      >
        <Field label="Nome do produto">
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveProduct()} />
        </Field>
      </Modal>
    </>
  );
}
