'use client';
import { useEffect, useState } from 'react';
import { consumeSpool, saveRow } from '@/lib/data';
import { grams, num, toNum } from '@/lib/format';
import { MATERIALS, filamentLabel, gramsToMeters, metersToGrams, normalizeHex, remaining } from '@/lib/spool';
import type { Filament, Printer, Spool, Vendor } from '@/lib/types';
import { ColorDot, Field, Modal, NumInput, Tabs, useToast } from './ui';

// ======================= Carretel =======================
export function SpoolForm({
  open,
  onClose,
  spool,
  filaments,
  printers,
  locations,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  spool: Partial<Spool> | null;
  filaments: Filament[];
  printers: Printer[];
  locations: string[];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<Partial<Spool>>({});
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setF(spool ?? { initial_weight: 1000, used_weight: 0, archived: false });
      setQty(1);
    }
  }, [open, spool]);

  const fil = filaments.find((x) => x.id === f.filament_id);
  const set = (p: Partial<Spool>) => setF((o) => ({ ...o, ...p }));

  function pickFilament(id: number) {
    const x = filaments.find((y) => y.id === id);
    set({
      filament_id: id,
      ...(f.id
        ? {}
        : {
            initial_weight: x?.weight ?? 1000,
            spool_weight: x?.spool_weight ?? x?.vendor?.empty_spool_weight ?? null,
            price: x?.price ?? null,
          }),
    });
  }

  async function submit() {
    if (!f.filament_id) return toast('Escolha um filamento', 'bad');
    setBusy(true);
    try {
      const row = {
        ...f,
        location: f.location?.trim() || null,
        slot: f.printer_id ? f.slot || null : null,
      };
      const n = f.id ? 1 : Math.max(1, qty);
      for (let i = 0; i < n; i++) await saveRow('spools', row);
      toast(f.id ? 'Carretel atualizado' : n > 1 ? `${n} carretéis criados` : 'Carretel criado');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    setBusy(false);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={f.id ? `Editar carretel #${f.id}` : 'Novo carretel'}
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
        <Field label="Filamento" className="col-span-2">
          <div className="flex items-center gap-2">
            <ColorDot hex={fil?.color_hex} multi={fil?.multi_color_hexes} size={28} />
            <select className="input" value={f.filament_id ?? ''} onChange={(e) => pickFilament(Number(e.target.value))}>
              <option value="">Selecione…</option>
              {filaments.map((x) => (
                <option key={x.id} value={x.id}>
                  {filamentLabel(x)}
                </option>
              ))}
            </select>
          </div>
          {filaments.length === 0 && <span className="mt-1 block text-xs text-warn">Cadastre um filamento primeiro (menu Filamentos).</span>}
        </Field>
        <Field label="Peso inicial (filamento)">
          <NumInput value={f.initial_weight} onChange={(v) => set({ initial_weight: v ?? 0 })} suffix="g" />
        </Field>
        <Field label="Já usado">
          <NumInput value={f.used_weight} onChange={(v) => set({ used_weight: v ?? 0 })} suffix="g" />
        </Field>
        <Field label="Peso do carretel vazio" hint="Para medir pela balança">
          <NumInput value={f.spool_weight} onChange={(v) => set({ spool_weight: v })} suffix="g" />
        </Field>
        <Field label="Preço pago">
          <NumInput value={f.price} onChange={(v) => set({ price: v })} suffix="R$" />
        </Field>
        <Field label="Localização">
          <input className="input" list="locs" value={f.location ?? ''} onChange={(e) => set({ location: e.target.value })} placeholder="Ex: Prateleira A, Caixa seca" />
          <datalist id="locs">
            {locations.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>
        <Field label="Lote">
          <input className="input" value={f.lot_nr ?? ''} onChange={(e) => set({ lot_nr: e.target.value })} />
        </Field>
        <Field label="Carregado na impressora">
          <select className="input" value={f.printer_id ?? ''} onChange={(e) => set({ printer_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">— Nenhuma —</option>
            {printers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Slot (AMS / IFS)">
          <select className="input" value={f.slot ?? ''} disabled={!f.printer_id} onChange={(e) => set({ slot: e.target.value || null })}>
            <option value="">—</option>
            {['1', '2', '3', '4', 'Ext'].map((s) => (
              <option key={s} value={s}>
                {s === 'Ext' ? 'Externo' : `Slot ${s}`}
              </option>
            ))}
          </select>
        </Field>
        {!f.id && (
          <Field label="Quantidade de carretéis iguais">
            <NumInput value={qty} onChange={(v) => setQty(Math.max(1, Math.min(50, Math.round(v ?? 1))))} />
          </Field>
        )}
        {f.id && (
          <Field label="Status">
            <select className="input" value={f.archived ? '1' : '0'} onChange={(e) => set({ archived: e.target.value === '1' })}>
              <option value="0">Ativo</option>
              <option value="1">Arquivado (acabou)</option>
            </select>
          </Field>
        )}
        <Field label="Observação" className="col-span-2">
          <textarea className="input min-h-[60px]" value={f.comment ?? ''} onChange={(e) => set({ comment: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

// ======================= Uso / medição =======================
export function UseSpoolModal({ spool, onClose, onSaved }: { spool: Spool | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<'use' | 'measure' | 'add'>('use');
  const [unit, setUnit] = useState<'g' | 'm'>('g');
  const [value, setValue] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(null);
    setMode('use');
  }, [spool]);

  if (!spool) return null;
  const fil = spool.filament;
  const density = fil?.density ?? 1.24;
  const diameter = fil?.diameter ?? 1.75;
  const rem = remaining(spool);
  const emptyW = spool.spool_weight ?? fil?.spool_weight ?? fil?.vendor?.empty_spool_weight ?? null;

  let delta = 0; // gramas a adicionar no "usado"
  if (value !== null) {
    if (mode === 'use') delta = unit === 'g' ? value : metersToGrams(value, density, diameter);
    if (mode === 'add') delta = -(unit === 'g' ? value : metersToGrams(value, density, diameter));
    if (mode === 'measure' && emptyW !== null) {
      const newRemaining = Math.max(0, value - emptyW);
      delta = rem - newRemaining;
    }
  }

  async function submit() {
    if (value === null || delta === 0) return onClose();
    setBusy(true);
    try {
      await consumeSpool(spool!.id, delta);
      toast(delta > 0 ? `Descontado ${grams(delta)}` : `Adicionado ${grams(-delta)}`);
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    setBusy(false);
  }

  return (
    <Modal
      open={!!spool}
      onClose={onClose}
      title={`Carretel #${spool.id}`}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy || value === null}>
            Confirmar
          </button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-3">
        <ColorDot hex={fil?.color_hex} multi={fil?.multi_color_hexes} size={36} />
        <div>
          <div className="font-semibold">{fil ? filamentLabel(fil) : '—'}</div>
          <div className="text-sm text-muted">
            Restante: <b className="text-fg">{grams(rem)}</b> · {num(gramsToMeters(rem, density, diameter), 1)} m
          </div>
        </div>
      </div>
      <Tabs
        value={mode}
        onChange={(m) => {
          setMode(m);
          setValue(null);
        }}
        items={[
          { value: 'use', label: 'Usar' },
          { value: 'measure', label: 'Pesar na balança' },
          { value: 'add', label: 'Devolver' },
        ]}
      />
      <div className="mt-4 space-y-3">
        {mode === 'measure' ? (
          emptyW === null ? (
            <p className="text-sm text-warn">Informe o peso do carretel vazio (editar carretel ou filamento) para usar a balança.</p>
          ) : (
            <Field label="Peso total na balança (carretel + filamento)" hint={`Carretel vazio: ${grams(emptyW)}`}>
              <NumInput value={value} onChange={setValue} suffix="g" autoFocus />
            </Field>
          )
        ) : (
          <>
            <div className="flex gap-2">
              <NumInput className="flex-1" value={value} onChange={setValue} suffix={unit} autoFocus placeholder="Quantidade" />
              <select className="input w-24" value={unit} onChange={(e) => setUnit(e.target.value as 'g' | 'm')}>
                <option value="g">gramas</option>
                <option value="m">metros</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              {[5, 10, 25, 50, 100, 250].map((q) => (
                <button key={q} className="btn px-3 py-1" onClick={() => setValue((value ?? 0) + q)}>
                  +{q}
                </button>
              ))}
            </div>
          </>
        )}
        {value !== null && (
          <div className="rounded-xl bg-card2 p-3 text-sm">
            Depois: <b>{grams(Math.max(0, rem - delta))}</b> restantes{' '}
            <span className="text-muted">({delta >= 0 ? `-${grams(delta)}` : `+${grams(-delta)}`})</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ======================= Filamento =======================
export function FilamentForm({
  open,
  onClose,
  filament,
  vendors,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  filament: Partial<Filament> | null;
  vendors: Vendor[];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<Partial<Filament>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(filament ?? { material: 'PLA', density: 1.24, diameter: 1.75, weight: 1000, color_hex: '#FFFFFF' });
  }, [open, filament]);
  const set = (p: Partial<Filament>) => setF((o) => ({ ...o, ...p }));

  async function submit() {
    if (!f.name?.trim()) return toast('Informe o nome / cor', 'bad');
    setBusy(true);
    try {
      await saveRow('filaments', { ...f, color_hex: normalizeHex(f.color_hex), multi_color_hexes: f.multi_color_hexes?.trim() || null });
      toast('Filamento salvo');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    setBusy(false);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={f.id ? 'Editar filamento' : 'Novo filamento'}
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
        <Field label="Fabricante">
          <select
            className="input"
            value={f.vendor_id ?? ''}
            onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null;
              const v = vendors.find((x) => x.id === id);
              set({ vendor_id: id, spool_weight: f.spool_weight ?? v?.empty_spool_weight ?? null });
            }}
          >
            <option value="">— Sem fabricante —</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Material">
          <input
            className="input"
            list="materials"
            value={f.material ?? ''}
            onChange={(e) => {
              const m = e.target.value;
              set({ material: m, ...(MATERIALS[m] ? { density: MATERIALS[m] } : {}) });
            }}
          />
          <datalist id="materials">
            {Object.keys(MATERIALS).map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Field>
        <Field label="Nome / cor" className="col-span-2">
          <input className="input" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder="Ex: Preto Basic, Silk Dourado" />
        </Field>
        <Field label="Cor">
          <div className="flex gap-2">
            <input
              type="color"
              className="h-[38px] w-12 shrink-0 cursor-pointer rounded-xl border border-line bg-bg p-1"
              value={normalizeHex(f.color_hex) ?? '#FFFFFF'}
              onChange={(e) => set({ color_hex: e.target.value.toUpperCase() })}
            />
            <input className="input" value={f.color_hex ?? ''} onChange={(e) => set({ color_hex: e.target.value })} placeholder="#FFFFFF" />
          </div>
        </Field>
        <Field label="Multicor (opcional)" hint="Hex separados por vírgula">
          <input className="input" value={f.multi_color_hexes ?? ''} onChange={(e) => set({ multi_color_hexes: e.target.value })} placeholder="FF0000,0000FF" />
        </Field>
        <Field label="Peso líquido">
          <NumInput value={f.weight} onChange={(v) => set({ weight: v })} suffix="g" />
        </Field>
        <Field label="Preço do carretel">
          <NumInput value={f.price} onChange={(v) => set({ price: v })} suffix="R$" />
        </Field>
        <Field label="Carretel vazio pesa">
          <NumInput value={f.spool_weight} onChange={(v) => set({ spool_weight: v })} suffix="g" />
        </Field>
        <Field label="Diâmetro">
          <NumInput value={f.diameter} onChange={(v) => set({ diameter: v ?? 1.75 })} suffix="mm" />
        </Field>
        <Field label="Densidade">
          <NumInput value={f.density} onChange={(v) => set({ density: v ?? 1.24 })} suffix="g/cm³" />
        </Field>
        <Field label="Código / SKU">
          <input className="input" value={f.article_number ?? ''} onChange={(e) => set({ article_number: e.target.value })} />
        </Field>
        <Field label="Temp. bico">
          <NumInput value={f.extruder_temp} onChange={(v) => set({ extruder_temp: v === null ? null : Math.round(v) })} suffix="°C" />
        </Field>
        <Field label="Temp. mesa">
          <NumInput value={f.bed_temp} onChange={(v) => set({ bed_temp: v === null ? null : Math.round(v) })} suffix="°C" />
        </Field>
        <Field label="Observação" className="col-span-2">
          <textarea className="input min-h-[60px]" value={f.comment ?? ''} onChange={(e) => set({ comment: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

// ======================= Fabricante =======================
export function VendorForm({ open, onClose, vendor, onSaved }: { open: boolean; onClose: () => void; vendor: Partial<Vendor> | null; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<Vendor>>({});
  useEffect(() => {
    if (open) setF(vendor ?? {});
  }, [open, vendor]);
  async function submit() {
    if (!f.name?.trim()) return toast('Informe o nome', 'bad');
    try {
      await saveRow('vendors', f);
      toast('Fabricante salvo');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={f.id ? 'Editar fabricante' : 'Novo fabricante'}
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
      <div className="space-y-3">
        <Field label="Nome">
          <input className="input" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex: Bambu Lab, Voolt3D, 3D Lab" />
        </Field>
        <Field label="Site">
          <input className="input" value={f.website ?? ''} onChange={(e) => setF({ ...f, website: e.target.value })} />
        </Field>
        <Field label="Peso do carretel vazio (padrão)">
          <NumInput value={f.empty_spool_weight} onChange={(v) => setF({ ...f, empty_spool_weight: v })} suffix="g" />
        </Field>
        <Field label="Observação">
          <textarea className="input" value={f.comment ?? ''} onChange={(e) => setF({ ...f, comment: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export function toNumOrNull(v: unknown) {
  return v === '' || v === null || v === undefined ? null : toNum(v);
}
