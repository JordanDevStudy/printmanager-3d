'use client';
import { clsx } from 'clsx';
import { Archive, Disc3, Download, Minus, Pencil, Plus, QrCode, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SpoolForm, UseSpoolModal } from '@/components/forms';
import { useApp } from '@/components/AppProvider';
import { Bar, ColorDot, Empty, Loading, PageHeader, useToast } from '@/components/ui';
import { deleteRow, saveRow, useRows } from '@/lib/data';
import { useQuickAction } from '@/lib/quick';
import { grams, money, num } from '@/lib/format';
import { FILAMENT_SELECT, SPOOL_SELECT, gramsToMeters, remaining, remainingPct, spoolValue } from '@/lib/spool';
import type { Filament, Printer, Spool } from '@/lib/types';

export default function SpoolsPage() {
  const toast = useToast();
  const { settings } = useApp();
  const spools = useRows<Spool>('spools', SPOOL_SELECT);
  const filaments = useRows<Filament>('filaments', FILAMENT_SELECT, { column: 'name', ascending: true });
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });

  const [q, setQ] = useState('');
  const [material, setMaterial] = useState('');
  const [location, setLocation] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState<'recent' | 'remaining' | 'name'>('recent');
  const [editing, setEditing] = useState<Partial<Spool> | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [using, setUsing] = useState<Spool | null>(null);
  const [selected, setSelected] = useState<number[]>([]);

  const locations = useMemo(
    () => Array.from(new Set(spools.rows.map((s) => s.location).filter(Boolean) as string[])).sort(),
    [spools.rows],
  );
  const materials = useMemo(
    () => Array.from(new Set(spools.rows.map((s) => s.filament?.material).filter(Boolean) as string[])).sort(),
    [spools.rows],
  );

  const list = useMemo(() => {
    const term = q.toLowerCase().trim();
    let r = spools.rows.filter((s) => {
      if (!showArchived && s.archived) return false;
      if (material && s.filament?.material !== material) return false;
      if (location && s.location !== location) return false;
      if (term) {
        const hay = `${s.id} ${s.filament?.name} ${s.filament?.material} ${s.filament?.vendor?.name} ${s.location} ${s.lot_nr} ${s.comment}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
    if (sort === 'remaining') r = [...r].sort((a, b) => remaining(a) - remaining(b));
    if (sort === 'name') r = [...r].sort((a, b) => `${a.filament?.material}${a.filament?.name}`.localeCompare(`${b.filament?.material}${b.filament?.name}`));
    return r;
  }, [spools.rows, q, material, location, showArchived, sort]);

  const active = spools.rows.filter((s) => !s.archived);
  const totalG = active.reduce((a, s) => a + remaining(s), 0);
  const totalV = active.reduce((a, s) => a + spoolValue(s), 0);

  function openForm(s: Partial<Spool> | null) {
    setEditing(s);
    setFormOpen(true);
  }
  useQuickAction('#new', () => openForm(null));

  async function archive(s: Spool) {
    await saveRow('spools', { id: s.id, archived: !s.archived });
    toast(s.archived ? 'Carretel reativado' : 'Carretel arquivado');
    spools.reload();
  }

  async function remove(s: Spool) {
    if (!confirm(`Excluir o carretel #${s.id}? Isso não pode ser desfeito.`)) return;
    try {
      await deleteRow('spools', s.id);
      spools.reload();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  function exportCsv() {
    const head = ['id', 'fabricante', 'material', 'nome', 'cor', 'inicial_g', 'usado_g', 'restante_g', 'local', 'lote', 'preco', 'arquivado'];
    const rows = spools.rows.map((s) => [
      s.id,
      s.filament?.vendor?.name ?? '',
      s.filament?.material ?? '',
      s.filament?.name ?? '',
      s.filament?.color_hex ?? '',
      s.initial_weight,
      s.used_weight,
      remaining(s),
      s.location ?? '',
      s.lot_nr ?? '',
      s.price ?? '',
      s.archived ? 'sim' : 'não',
    ]);
    const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = 'carreteis.csv';
    a.click();
  }

  const toggleSel = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <PageHeader
        title="Carretéis"
        subtitle={`${active.length} ativos · ${grams(totalG)} em estoque · ${money(totalV)}`}
        actions={
          <>
            {selected.length > 0 && (
              <Link className="btn" href={`/spools/labels?ids=${selected.join(',')}`}>
                <QrCode size={16} /> Etiquetas ({selected.length})
              </Link>
            )}
            <button className="btn" onClick={exportCsv} title="Exportar CSV">
              <Download size={16} />
            </button>
            <button className="btn-primary" onClick={() => openForm(null)}>
              <Plus size={16} /> Novo carretel
            </button>
          </>
        }
      />

      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder="Buscar por cor, material, local, #id…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={material} onChange={(e) => setMaterial(e.target.value)}>
          <option value="">Todos materiais</option>
          {materials.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select className="input" value={location} onChange={(e) => setLocation(e.target.value)}>
          <option value="">Todos locais</option>
          {locations.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="recent">Mais recentes</option>
          <option value="remaining">Menos restante</option>
          <option value="name">Material / nome</option>
        </select>
      </div>
      <label className="mb-4 flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Mostrar arquivados
      </label>

      {spools.loading ? (
        <Loading />
      ) : spools.error ? (
        <Empty title="Erro ao carregar" text={spools.error} />
      ) : list.length === 0 ? (
        <Empty
          icon={<Disc3 size={40} />}
          title="Nenhum carretel"
          text="Cadastre seus filamentos e depois adicione os carretéis que você tem em estoque."
          action={
            <button className="btn-primary" onClick={() => openForm(null)}>
              <Plus size={16} /> Adicionar carretel
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => {
            const f = s.filament;
            const rem = remaining(s);
            const pctv = remainingPct(s);
            const low = rem <= settings.low_stock_g;
            const printer = printers.rows.find((p) => p.id === s.printer_id);
            return (
              <div key={s.id} className={clsx('card card-hover flex flex-col p-4', s.archived && 'opacity-60', selected.includes(s.id) && 'ring-2 ring-accent')}>
                <div className="flex items-start gap-3">
                  <button onClick={() => toggleSel(s.id)} title="Selecionar para etiqueta">
                    <ColorDot hex={f?.color_hex} multi={f?.multi_color_hexes} size={40} />
                  </button>
                  <Link href={`/spools/${s.id}`} className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted">#{s.id}</span>
                      <span className="chip bg-card2">{f?.material}</span>
                      {low && !s.archived && <span className="chip bg-bad/15 text-bad">baixo</span>}
                    </div>
                    <div className="truncate font-semibold">{f?.name}</div>
                    <div className="truncate text-xs text-muted">{f?.vendor?.name ?? 'Sem fabricante'}</div>
                  </Link>
                </div>
                <div className="mt-3">
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="font-semibold">{grams(rem)}</span>
                    <span className="text-xs text-muted">
                      {num(gramsToMeters(rem, f?.density, f?.diameter), 0)} m · {num(pctv)}%
                    </span>
                  </div>
                  <Bar value={pctv} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted">
                  {s.location && <span className="chip bg-card2">📍 {s.location}</span>}
                  {printer && (
                    <span className="chip bg-info/15 text-info">
                      🖨 {printer.name}
                      {s.slot ? ` · ${s.slot}` : ''}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-center gap-1 border-t border-line pt-3">
                  <button className="btn flex-1 py-1.5" onClick={() => setUsing(s)}>
                    <Minus size={15} /> Usar / pesar
                  </button>
                  <button className="btn-icon" title="Editar" onClick={() => openForm(s)}>
                    <Pencil size={16} />
                  </button>
                  <Link className="btn-icon" title="Etiqueta" href={`/spools/labels?ids=${s.id}`}>
                    <QrCode size={16} />
                  </Link>
                  <button className="btn-icon" title={s.archived ? 'Reativar' : 'Arquivar'} onClick={() => archive(s)}>
                    <Archive size={16} />
                  </button>
                  <button className="btn-icon hover:text-bad" title="Excluir" onClick={() => remove(s)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SpoolForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        spool={editing}
        filaments={filaments.rows}
        printers={printers.rows}
        locations={locations}
        onSaved={spools.reload}
      />
      <UseSpoolModal spool={using} onClose={() => setUsing(null)} onSaved={spools.reload} />
    </>
  );
}
