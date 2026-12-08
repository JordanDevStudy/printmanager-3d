'use client';
import { clsx } from 'clsx';
import { Clock, Layers, Pencil, Plus, Printer as PrinterIcon, Thermometer, Trash2, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, ColorDot, Empty, Field, Loading, Modal, NumInput, PageHeader, useToast } from '@/components/ui';
import { deleteRow, saveRow, useRows } from '@/lib/data';
import { ago, duration, grams, money, num } from '@/lib/format';
import { SPOOL_SELECT, normalizeHex, remaining, spoolLabel } from '@/lib/spool';
import { STATE_LABEL, liveState } from '@/lib/printers';
import type { Printer, PrintJob, Spool } from '@/lib/types';

const PRESETS: Record<string, Partial<Printer>> = {
  'Bambu Lab A1': { kind: 'bambu', model: 'A1', power_w: 95 },
  'Bambu Lab A1 mini': { kind: 'bambu', model: 'A1 mini', power_w: 80 },
  'Bambu Lab P1S': { kind: 'bambu', model: 'P1S', power_w: 130 },
  'Bambu Lab X1C': { kind: 'bambu', model: 'X1 Carbon', power_w: 150 },
  'Flashforge AD5X': { kind: 'flashforge', model: 'AD5X', power_w: 110 },
  'Flashforge Adventurer 5M': { kind: 'flashforge', model: 'Adventurer 5M', power_w: 100 },
  Outra: { kind: 'other', power_w: 150 },
};

export default function PrintersPage() {
  const toast = useToast();
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });
  const spools = useRows<Spool>('spools', SPOOL_SELECT);
  const jobs = useRows<PrintJob>('print_jobs', 'id, printer_id, duration_min, status');
  const [editing, setEditing] = useState<Partial<Printer> | null>(null);
  const [, tick] = useState(0);

  // Atualiza o status ao vivo a cada 10 s
  useEffect(() => {
    const t = setInterval(() => {
      printers.reload();
      tick((x) => x + 1);
    }, 10000);
    return () => clearInterval(t);
  }, [printers.reload]);

  async function assignSlot(printer: Printer, slot: string, spoolId: number | null) {
    const current = spools.rows.find((s) => s.printer_id === printer.id && s.slot === slot);
    if (current) await saveRow('spools', { id: current.id, printer_id: null, slot: null });
    if (spoolId) await saveRow('spools', { id: spoolId, printer_id: printer.id, slot });
    spools.reload();
    toast('Slot atualizado');
  }

  async function remove(p: Printer) {
    if (!confirm(`Excluir a impressora "${p.name}"?`)) return;
    await deleteRow('printers', p.id);
    printers.reload();
  }

  return (
    <>
      <PageHeader
        title="Impressoras"
        subtitle="Status ao vivo via ponte local (bridge), custos de máquina e filamentos carregados"
        actions={
          <button className="btn-primary" onClick={() => setEditing({ kind: 'bambu', power_w: 120, life_hours: 5000, maintenance_hour: 0.5, purchase_price: 0, hours_offset: 0, connection: { enabled: false } })}>
            <Plus size={16} /> Nova impressora
          </button>
        }
      />
      {printers.loading ? (
        <Loading />
      ) : printers.rows.length === 0 ? (
        <Empty icon={<PrinterIcon size={40} />} title="Nenhuma impressora" text="Cadastre sua Bambu Lab e sua AD5X para calcular custos e acompanhar as impressões." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {printers.rows.map((p) => {
            const st = p.status;
            const state = liveState(p);
            const meta = STATE_LABEL[state];
            const printing = state === 'printing' || state === 'paused';
            const hours = jobs.rows.filter((j) => j.printer_id === p.id && j.status !== 'printing').reduce((a, j) => a + Number(j.duration_min || 0), 0) / 60 + Number(p.hours_offset || 0);
            const slotIds = Array.from(new Set(['1', '2', '3', '4', ...(st?.slots?.map((s) => s.id) ?? []), 'Ext']));
            return (
              <div key={p.id} className="card min-w-0 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold">{p.name}</h3>
                      <span className={clsx('chip', meta.cls)}>{meta.label}</span>
                    </div>
                    <div className="text-sm text-muted">
                      {p.model || p.kind} · {num(hours, 0)} h de uso
                    </div>
                  </div>
                  <div className="flex">
                    <button className="btn-icon" onClick={() => setEditing(p)}>
                      <Pencil size={16} />
                    </button>
                    <button className="btn-icon hover:text-bad" onClick={() => remove(p)}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                {printing && st && (
                  <div className="mt-4 rounded-xl bg-card2 p-3">
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="truncate font-medium">{st.file || 'Imprimindo'}</span>
                      <span className="font-semibold">{num(st.progress ?? 0)}%</span>
                    </div>
                    <Bar value={st.progress ?? 0} tone="info" />
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      {st.remaining_min !== undefined && (
                        <span className="flex items-center gap-1">
                          <Clock size={13} /> faltam {duration(st.remaining_min)}
                        </span>
                      )}
                      {st.total_layers ? (
                        <span className="flex items-center gap-1">
                          <Layers size={13} /> camada {st.layer}/{st.total_layers}
                        </span>
                      ) : null}
                    </div>
                  </div>
                )}

                {st && state !== 'offline' && state !== 'unknown' && (
                  <div className="mt-3 flex flex-wrap gap-4 text-sm">
                    <span className="flex items-center gap-1">
                      <Thermometer size={14} className="text-accent" /> Bico {num(st.nozzle ?? 0)}°{st.nozzle_target ? `/${num(st.nozzle_target)}°` : ''}
                    </span>
                    <span className="flex items-center gap-1">
                      <Thermometer size={14} className="text-info" /> Mesa {num(st.bed ?? 0)}°{st.bed_target ? `/${num(st.bed_target)}°` : ''}
                    </span>
                    {st.error && <span className="text-bad">{st.error}</span>}
                  </div>
                )}

                <div className="mt-2 flex items-center gap-1 text-xs text-muted">
                  {p.connection?.enabled ? <Wifi size={13} /> : <WifiOff size={13} />}
                  {p.connection?.enabled ? `Ponte: atualizado ${ago(p.status_updated_at)}` : 'Integração desligada (edite para configurar)'}
                </div>

                <div className="mt-4">
                  <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{p.kind === 'flashforge' ? 'IFS' : 'AMS'} / filamentos carregados</div>
                  <div className="space-y-1.5">
                    {slotIds.map((sid) => {
                      const live = st?.slots?.find((s) => s.id === sid);
                      const assigned = spools.rows.find((s) => s.printer_id === p.id && s.slot === sid);
                      const hex = assigned?.filament?.color_hex ?? normalizeHex(live?.color);
                      return (
                        <div key={sid} className={clsx('flex items-center gap-2 rounded-xl px-2 py-1.5', st?.active_slot === sid && printing ? 'bg-info/10 ring-1 ring-info/40' : 'bg-card2/60')}>
                          <span className="w-8 text-center text-xs font-semibold text-muted">{sid === 'Ext' ? 'Ext' : sid}</span>
                          <ColorDot hex={hex} size={18} />
                          <select
                            className="w-0 min-w-0 flex-1 truncate bg-transparent text-sm outline-none"
                            value={assigned?.id ?? ''}
                            onChange={(e) => assignSlot(p, sid, e.target.value ? Number(e.target.value) : null)}
                          >
                            <option value="">{live?.type ? `${live.type} (não vinculado)` : '— vazio —'}</option>
                            {spools.rows
                              .filter((s) => !s.archived)
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  #{s.id} {spoolLabel(s)} · {grams(remaining(s))}
                                </option>
                              ))}
                          </select>
                          {live?.remain !== undefined && live?.remain !== null && live.remain >= 0 && <span className="text-xs text-muted">{live.remain}%</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center text-xs">
                  <div>
                    <div className="text-muted">Potência</div>
                    <div className="font-semibold">{p.power_w} W</div>
                  </div>
                  <div>
                    <div className="text-muted">Depreciação</div>
                    <div className="font-semibold">{money(p.life_hours ? p.purchase_price / p.life_hours : 0)}/h</div>
                  </div>
                  <div>
                    <div className="text-muted">Manutenção</div>
                    <div className="font-semibold">{money(p.maintenance_hour)}/h</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <PrinterForm printer={editing} onClose={() => setEditing(null)} onSaved={printers.reload} />
    </>
  );
}

function PrinterForm({ printer, onClose, onSaved }: { printer: Partial<Printer> | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<Printer>>({});
  useEffect(() => {
    if (printer) setF(printer);
  }, [printer]);
  const set = (p: Partial<Printer>) => setF((o) => ({ ...o, ...p }));
  const conn = f.connection ?? {};
  const setConn = (c: Partial<NonNullable<Printer['connection']>>) => set({ connection: { ...conn, ...c } });

  async function submit() {
    if (!f.name?.trim()) return toast('Informe um nome', 'bad');
    try {
      await saveRow('printers', f, ['status', 'status_updated_at', 'active_job_id']);
      toast('Impressora salva');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  return (
    <Modal
      open={!!printer}
      onClose={onClose}
      title={f.id ? 'Editar impressora' : 'Nova impressora'}
      wide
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
      {!f.id && (
        <div className="mb-4 flex flex-wrap gap-2">
          {Object.entries(PRESETS).map(([name, p]) => (
            <button key={name} className="btn px-2.5 py-1 text-xs" onClick={() => set({ ...p, name: f.name || name })}>
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Nome" className="col-span-2 sm:col-span-1">
          <input className="input" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Modelo">
          <input className="input" value={f.model ?? ''} onChange={(e) => set({ model: e.target.value })} />
        </Field>
        <Field label="Tipo / marca">
          <select className="input" value={f.kind} onChange={(e) => set({ kind: e.target.value as Printer['kind'] })}>
            <option value="bambu">Bambu Lab</option>
            <option value="flashforge">Flashforge (AD5X / 5M)</option>
            <option value="other">Outra</option>
          </select>
        </Field>
        <Field label="Consumo médio" hint="Média real imprimindo (não o pico da fonte)">
          <NumInput value={f.power_w} onChange={(v) => set({ power_w: v ?? 0 })} suffix="W" />
        </Field>
        <Field label="Valor pago">
          <NumInput value={f.purchase_price} onChange={(v) => set({ purchase_price: v ?? 0 })} suffix="R$" />
        </Field>
        <Field label="Vida útil estimada">
          <NumInput value={f.life_hours} onChange={(v) => set({ life_hours: v ?? 0 })} suffix="h" />
        </Field>
        <Field label="Manutenção" hint="Bicos, correias, PEI…">
          <NumInput value={f.maintenance_hour} onChange={(v) => set({ maintenance_hour: v ?? 0 })} suffix="R$/h" />
        </Field>
        <Field label="Horas já usadas" hint="Antes de usar o app">
          <NumInput value={f.hours_offset} onChange={(v) => set({ hours_offset: v ?? 0 })} suffix="h" />
        </Field>
      </div>

      {f.kind !== 'other' && (
        <div className="mt-5 rounded-2xl border border-line p-4">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={!!conn.enabled} onChange={(e) => setConn({ enabled: e.target.checked })} /> Integração ao vivo (ponte local)
          </label>
          <p className="mt-1 text-xs text-muted">
            {f.kind === 'bambu'
              ? 'Na impressora: Configurações → Rede → ative "Modo somente LAN" e "Modo desenvolvedor". Anote IP, código de acesso e número de série.'
              : 'Na AD5X: Configurações → Rede/Wi-Fi → ative o modo LAN e anote o IP, o número de série (SN) e o código de verificação (check code).'}
          </p>
          {conn.enabled && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="IP na rede local">
                <input className="input" value={conn.ip ?? ''} onChange={(e) => setConn({ ip: e.target.value.trim() })} placeholder="192.168.0.50" />
              </Field>
              <Field label="Número de série">
                <input className="input" value={conn.serial ?? ''} onChange={(e) => setConn({ serial: e.target.value.trim() })} />
              </Field>
              {f.kind === 'bambu' ? (
                <Field label="Código de acesso (LAN)">
                  <input className="input" value={conn.access_code ?? ''} onChange={(e) => setConn({ access_code: e.target.value.trim() })} />
                </Field>
              ) : (
                <Field label="Check code">
                  <input className="input" value={conn.check_code ?? ''} onChange={(e) => setConn({ check_code: e.target.value.trim() })} />
                </Field>
              )}
            </div>
          )}
        </div>
      )}
      <Field label="Observações" className="mt-3">
        <textarea className="input" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </Modal>
  );
}
