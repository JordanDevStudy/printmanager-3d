'use client';
import { Boxes, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FilamentForm, VendorForm } from '@/components/forms';
import { ColorDot, Empty, Loading, PageHeader, Tabs, useToast } from '@/components/ui';
import { deleteRow, saveRow, useRows } from '@/lib/data';
import { grams, money } from '@/lib/format';
import { FILAMENT_SELECT, filamentPriceKg, normalizeHex, remaining } from '@/lib/spool';
import type { Filament, Spool, Vendor } from '@/lib/types';

type DbFilament = {
  id: string;
  manufacturer: string;
  name: string;
  material: string;
  density: number;
  weight: number;
  spool_weight?: number | null;
  diameter: number;
  color_hex?: string;
  color_hexes?: string[];
  extruder_temp?: number | null;
  bed_temp?: number | null;
  finish?: string | null;
};

export default function FilamentsPage() {
  const [tab, setTab] = useState<'filaments' | 'vendors' | 'import'>('filaments');
  const filaments = useRows<Filament>('filaments', FILAMENT_SELECT, { column: 'material', ascending: true });
  const vendors = useRows<Vendor>('vendors', '*', { column: 'name', ascending: true });
  const spools = useRows<Spool>('spools', 'id, filament_id, initial_weight, used_weight, archived');

  return (
    <>
      <PageHeader title="Filamentos" subtitle="Catálogo de filamentos e fabricantes (os carretéis apontam para estes cadastros)" />
      <div className="mb-4">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'filaments', label: `Filamentos (${filaments.rows.length})` },
            { value: 'vendors', label: `Fabricantes (${vendors.rows.length})` },
            { value: 'import', label: 'Importar do SpoolmanDB' },
          ]}
        />
      </div>
      {tab === 'filaments' && <FilamentList filaments={filaments} vendors={vendors.rows} spools={spools.rows} />}
      {tab === 'vendors' && <VendorList vendors={vendors} filaments={filaments.rows} />}
      {tab === 'import' && <ImportDb vendors={vendors.rows} onImported={() => (filaments.reload(), vendors.reload())} />}
    </>
  );
}

function FilamentList({ filaments, vendors, spools }: { filaments: ReturnType<typeof useRows<Filament>>; vendors: Vendor[]; spools: Spool[] }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Partial<Filament> | null>(null);
  const [open, setOpen] = useState(false);
  const list = filaments.rows.filter((f) => `${f.name} ${f.material} ${f.vendor?.name} ${f.article_number}`.toLowerCase().includes(q.toLowerCase()));

  async function remove(f: Filament) {
    if (!confirm(`Excluir "${f.name}"?`)) return;
    try {
      await deleteRow('filaments', f.id);
      filaments.reload();
    } catch {
      toast('Não é possível excluir: existem carretéis usando este filamento.', 'bad');
    }
  }

  if (filaments.loading) return <Loading />;
  return (
    <>
      <div className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn-primary" onClick={() => (setEditing(null), setOpen(true))}>
          <Plus size={16} /> Novo
        </button>
      </div>
      {list.length === 0 ? (
        <Empty icon={<Boxes size={40} />} title="Nenhum filamento" text="Cadastre manualmente ou importe do SpoolmanDB (banco com milhares de filamentos)." />
      ) : (
        <div className="card divide-y divide-line">
          {list.map((f) => {
            const sp = spools.filter((s) => s.filament_id === f.id && !s.archived);
            const stock = sp.reduce((a, s) => a + remaining(s), 0);
            return (
              <div key={f.id} className="flex items-center gap-3 px-4 py-3">
                <ColorDot hex={f.color_hex} multi={f.multi_color_hexes} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="chip bg-card2">{f.material}</span>
                    <span className="truncate font-medium">{f.name}</span>
                  </div>
                  <div className="truncate text-xs text-muted">
                    {f.vendor?.name ?? 'Sem fabricante'} · {f.diameter} mm · {f.extruder_temp ?? '—'}/{f.bed_temp ?? '—'}°C
                    {f.price ? ` · ${money(filamentPriceKg(f))}/kg` : ''}
                  </div>
                </div>
                <div className="hidden text-right text-sm sm:block">
                  <div className="font-semibold">{grams(stock)}</div>
                  <div className="text-xs text-muted">{sp.length} carretel(is)</div>
                </div>
                <button className="btn-icon" onClick={() => (setEditing(f), setOpen(true))}>
                  <Pencil size={16} />
                </button>
                <button className="btn-icon hover:text-bad" onClick={() => remove(f)}>
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <FilamentForm open={open} onClose={() => setOpen(false)} filament={editing} vendors={vendors} onSaved={filaments.reload} />
    </>
  );
}

function VendorList({ vendors, filaments }: { vendors: ReturnType<typeof useRows<Vendor>>; filaments: Filament[] }) {
  const toast = useToast();
  const [editing, setEditing] = useState<Partial<Vendor> | null>(null);
  const [open, setOpen] = useState(false);
  async function remove(v: Vendor) {
    if (!confirm(`Excluir "${v.name}"?`)) return;
    try {
      await deleteRow('vendors', v.id);
      vendors.reload();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }
  if (vendors.loading) return <Loading />;
  return (
    <>
      <div className="mb-4 flex justify-end">
        <button className="btn-primary" onClick={() => (setEditing(null), setOpen(true))}>
          <Plus size={16} /> Novo fabricante
        </button>
      </div>
      {vendors.rows.length === 0 ? (
        <Empty title="Nenhum fabricante" />
      ) : (
        <div className="card divide-y divide-line">
          {vendors.rows.map((v) => (
            <div key={v.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{v.name}</div>
                <div className="text-xs text-muted">
                  {filaments.filter((f) => f.vendor_id === v.id).length} filamentos
                  {v.empty_spool_weight ? ` · carretel vazio ${v.empty_spool_weight} g` : ''}
                  {v.website ? ` · ${v.website}` : ''}
                </div>
              </div>
              <button className="btn-icon" onClick={() => (setEditing(v), setOpen(true))}>
                <Pencil size={16} />
              </button>
              <button className="btn-icon hover:text-bad" onClick={() => remove(v)}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      <VendorForm open={open} onClose={() => setOpen(false)} vendor={editing} onSaved={vendors.reload} />
    </>
  );
}

function ImportDb({ vendors, onImported }: { vendors: Vendor[]; onImported: () => void }) {
  const toast = useToast();
  const [db, setDb] = useState<DbFilament[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [maker, setMaker] = useState('');
  const [material, setMaterial] = useState('');
  const [price, setPrice] = useState<string>('');

  async function load() {
    setLoading(true);
    try {
      const r = await fetch('https://donkie.github.io/SpoolmanDB/filaments.json');
      setDb(await r.json());
    } catch {
      toast('Não foi possível baixar o SpoolmanDB', 'bad');
    }
    setLoading(false);
  }

  const makers = useMemo(() => Array.from(new Set((db ?? []).map((d) => d.manufacturer))).sort(), [db]);
  const materials = useMemo(() => Array.from(new Set((db ?? []).map((d) => d.material))).sort(), [db]);
  const results = useMemo(() => {
    if (!db) return [];
    const t = q.toLowerCase();
    return db
      .filter((d) => (!maker || d.manufacturer === maker) && (!material || d.material === material) && (!t || `${d.manufacturer} ${d.name} ${d.material}`.toLowerCase().includes(t)))
      .slice(0, 80);
  }, [db, q, maker, material]);

  async function importOne(d: DbFilament) {
    try {
      let vendor = vendors.find((v) => v.name.toLowerCase() === d.manufacturer.toLowerCase());
      if (!vendor) vendor = (await saveRow('vendors', { name: d.manufacturer, empty_spool_weight: d.spool_weight ?? null })) as Vendor;
      const hexes = d.color_hexes?.length ? d.color_hexes.join(',') : null;
      await saveRow('filaments', {
        vendor_id: vendor.id,
        name: d.name,
        material: d.material,
        color_hex: normalizeHex(d.color_hex ?? d.color_hexes?.[0]),
        multi_color_hexes: hexes,
        diameter: d.diameter,
        density: d.density,
        weight: d.weight,
        spool_weight: d.spool_weight ?? null,
        extruder_temp: d.extruder_temp ?? null,
        bed_temp: d.bed_temp ?? null,
        price: price ? Number(price.replace(',', '.')) : null,
        external_id: d.id,
      });
      toast(`Importado: ${d.manufacturer} ${d.name}`);
      onImported();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  if (!db)
    return (
      <Empty
        icon={<Download size={40} />}
        title="SpoolmanDB"
        text="Banco aberto da comunidade com milhares de filamentos (Bambu, Polymaker, eSun, Sunlu, Elegoo…) com cor, densidade, temperaturas e peso do carretel."
        action={
          <button className="btn-primary" onClick={load} disabled={loading}>
            {loading ? 'Baixando…' : 'Carregar banco'}
          </button>
        }
      />
    );

  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        <input className="input sm:col-span-2" placeholder="Buscar (ex: matte black)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={maker} onChange={(e) => setMaker(e.target.value)}>
          <option value="">Fabricante</option>
          {makers.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select className="input" value={material} onChange={(e) => setMaterial(e.target.value)}>
          <option value="">Material</option>
          {materials.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input className="input sm:col-span-2" placeholder="Preço do carretel ao importar (opcional, R$)" value={price} onChange={(e) => setPrice(e.target.value)} />
      </div>
      <div className="card divide-y divide-line">
        {results.map((d) => (
          <div key={d.id} className="flex items-center gap-3 px-4 py-2.5">
            <ColorDot hex={d.color_hex} multi={d.color_hexes?.join(',')} size={26} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">
                {d.manufacturer} · {d.material} {d.name}
              </div>
              <div className="text-xs text-muted">
                {d.weight} g · {d.diameter} mm · {d.extruder_temp ?? '—'}/{d.bed_temp ?? '—'}°C{d.spool_weight ? ` · carretel ${d.spool_weight} g` : ''}
              </div>
            </div>
            <button className="btn py-1.5" onClick={() => importOne(d)}>
              <Plus size={15} /> Importar
            </button>
          </div>
        ))}
        {results.length === 0 && <p className="p-4 text-sm text-muted">Nada encontrado.</p>}
      </div>
      <p className="mt-2 text-xs text-muted">Mostrando até 80 resultados — refine a busca.</p>
    </>
  );
}
