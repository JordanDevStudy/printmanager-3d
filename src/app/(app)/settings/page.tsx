'use client';
import { Download, LogOut, Save, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import { Field, NumInput, PageHeader, useToast } from '@/components/ui';
import { SpoolmanImport } from '@/components/SpoolmanImport';
import { supabase } from '@/lib/supabase';
import type { Settings } from '@/lib/types';

// ordem importa para restaurar (dependências primeiro)
const TABLES = ['vendors', 'filaments', 'printers', 'spools', 'products', 'print_jobs', 'sales', 'expenses', 'orders'] as const;

export default function SettingsPage() {
  const toast = useToast();
  const { settings, saveSettings, session } = useApp();
  const [f, setF] = useState<Settings>(settings);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setF(settings), [settings]);
  const set = (p: Partial<Settings>) => setF((o) => ({ ...o, ...p }));

  async function save() {
    try {
      await saveSettings(f);
      toast('Configurações salvas');
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  async function backup() {
    const out: Record<string, unknown> = { version: 1, exported_at: new Date().toISOString(), settings };
    for (const t of TABLES) {
      const { data, error } = await supabase.from(t).select('*');
      if (error) return toast(error.message, 'bad');
      out[t] = data;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    a.download = `printmanager-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }

  async function restore(file: File) {
    if (!confirm('Restaurar este backup? Os registros serão ADICIONADOS aos atuais (com novos IDs).')) return;
    try {
      const data = JSON.parse(await file.text());
      const map: Record<string, Map<number, number>> = {};
      for (const t of TABLES) map[t] = new Map();
      const fk: Record<string, [string, string][]> = {
        filaments: [['vendor_id', 'vendors']],
        spools: [
          ['filament_id', 'filaments'],
          ['printer_id', 'printers'],
        ],
        print_jobs: [
          ['printer_id', 'printers'],
          ['product_id', 'products'],
        ],
        sales: [['product_id', 'products']],
        orders: [['sale_id', 'sales']],
      };
      for (const t of TABLES) {
        for (const row of (data[t] ?? []) as Record<string, any>[]) {
          const { id, user_id, created_at, ...rest } = row;
          for (const [col, ref] of fk[t] ?? []) if (rest[col]) rest[col] = map[ref].get(rest[col]) ?? null;
          if (t === 'printers') {
            rest.active_job_id = null;
            rest.status = null;
          }
          if (t === 'orders')
            rest.items = (rest.items ?? []).map((it: any) => ({
              ...it,
              product_id: it.product_id ? map.products.get(it.product_id) ?? null : null,
              filament_id: it.filament_id ? map.filaments.get(it.filament_id) ?? null : null,
              printer_id: it.printer_id ? map.printers.get(it.printer_id) ?? null : null,
            }));
          if (t === 'print_jobs') rest.usage = (rest.usage ?? []).map((u: any) => ({ ...u, spool_id: map.spools.get(u.spool_id) ?? u.spool_id }));
          const { data: ins, error } = await supabase.from(t).insert(rest).select('id').single();
          if (error) throw new Error(`${t}: ${error.message}`);
          map[t].set(id, ins.id);
        }
      }
      toast('Backup restaurado');
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  return (
    <>
      <PageHeader
        title="Configurações"
        actions={
          <button className="btn-primary" onClick={save}>
            <Save size={16} /> Salvar
          </button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">Negócio</h2>
          <Field label="Nome da empresa">
            <input className="input" value={f.business_name} onChange={(e) => set({ business_name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Moeda">
              <select className="input" value={f.currency} onChange={(e) => set({ currency: e.target.value })}>
                <option value="BRL">Real (R$)</option>
                <option value="USD">Dólar (US$)</option>
                <option value="EUR">Euro (€)</option>
              </select>
            </Field>
            <Field label="Alerta de estoque baixo">
              <NumInput value={f.low_stock_g} onChange={(v) => set({ low_stock_g: v ?? 0 })} suffix="g" />
            </Field>
          </div>
        </div>
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">Padrões da calculadora</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Energia elétrica" hint="Veja na conta de luz (com impostos)">
              <NumInput value={f.energy_price} onChange={(v) => set({ energy_price: v ?? 0 })} suffix="R$/kWh" />
            </Field>
            <Field label="Valor da sua hora">
              <NumInput value={f.labor_hour} onChange={(v) => set({ labor_hour: v ?? 0 })} suffix="R$/h" />
            </Field>
            <Field label="Margem de lucro">
              <NumInput value={f.margin_pct} onChange={(v) => set({ margin_pct: v ?? 0 })} suffix="%" />
            </Field>
            <Field label="Taxa de falha">
              <NumInput value={f.failure_pct} onChange={(v) => set({ failure_pct: v ?? 0 })} suffix="%" />
            </Field>
            <Field label="Impostos" hint="MEI ≈ 0% (DAS fixo); Simples ≈ 4–6%">
              <NumInput value={f.tax_pct} onChange={(v) => set({ tax_pct: v ?? 0 })} suffix="%" />
            </Field>
            <Field label="Taxa de plataforma padrão">
              <NumInput value={f.fee_pct} onChange={(v) => set({ fee_pct: v ?? 0 })} suffix="%" />
            </Field>
          </div>
        </div>
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">Backup</h2>
          <p className="text-sm text-muted">Baixe uma cópia de todos os seus dados em JSON (recomendado 1× por mês).</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={backup}>
              <Download size={16} /> Baixar backup
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              <Upload size={16} /> Restaurar
            </button>
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
          </div>
        </div>
        <SpoolmanImport />
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">Conta</h2>
          <p className="text-sm text-muted">Conectado como {session?.user.email}</p>
          <p className="text-xs text-muted">
            Ponte das impressoras: veja a pasta <code>bridge/</code> do projeto e o README para conectar a Bambu Lab e a AD5X.
          </p>
          <button className="btn-danger" onClick={() => supabase.auth.signOut()}>
            <LogOut size={16} /> Sair
          </button>
        </div>
      </div>
    </>
  );
}
