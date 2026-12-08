'use client';
import { clsx } from 'clsx';
import { AlertCircle, CheckCircle2, Pencil, Plus, ScrollText, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import { ColorDot, Empty, Field, Loading, Modal, NumInput, PageHeader, Tabs, useToast } from '@/components/ui';
import { adjustStock, consumeSpool, deleteRow, saveRow, useRows } from '@/lib/data';
import { dateTime, duration, grams, money } from '@/lib/format';
import { jobCost } from '@/lib/pricing';
import { useQuickAction } from '@/lib/quick';
import { SPOOL_SELECT, remaining, spoolLabel, spoolPriceKg } from '@/lib/spool';
import type { Printer, PrintJob, Product, Spool, Usage } from '@/lib/types';

const STATUS: Record<PrintJob['status'], { label: string; cls: string }> = {
  printing: { label: 'Imprimindo', cls: 'bg-info/15 text-info' },
  review: { label: 'Revisar', cls: 'bg-warn/15 text-warn' },
  done: { label: 'Concluída', cls: 'bg-ok/15 text-ok' },
  failed: { label: 'Falhou', cls: 'bg-bad/15 text-bad' },
};

export default function JobsPage() {
  const toast = useToast();
  const jobs = useRows<PrintJob>('print_jobs', '*', { column: 'started_at', ascending: false });
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });
  const products = useRows<Product>('products', '*', { column: 'name', ascending: true });
  const spools = useRows<Spool>('spools', SPOOL_SELECT);
  const [filter, setFilter] = useState<'all' | 'review' | 'done' | 'failed'>('all');
  const [editing, setEditing] = useState<Partial<PrintJob> | null>(null);

  const newJob = () => setEditing({ status: 'done', quantity: 1, usage: [], started_at: new Date().toISOString(), duration_min: 60 });
  useQuickAction('#new', newJob);
  const reviewCount = jobs.rows.filter((j) => j.status === 'review').length;
  const list = jobs.rows.filter((j) => filter === 'all' || j.status === filter);

  const reloadAll = () => {
    jobs.reload();
    spools.reload();
    products.reload();
  };

  async function remove(j: PrintJob) {
    const msg = j.usage_applied ? 'Excluir esta impressão? O filamento descontado será devolvido aos carretéis.' : 'Excluir esta impressão?';
    if (!confirm(msg)) return;
    try {
      if (j.usage_applied) {
        for (const u of j.usage) await consumeSpool(u.spool_id, -u.grams);
        if (j.status === 'done' && j.product_id) await adjustStock(j.product_id, -j.quantity);
      }
      await deleteRow('print_jobs', j.id);
      reloadAll();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
  }

  return (
    <>
      <PageHeader
        title="Impressões"
        subtitle="Histórico de impressões, consumo de filamento e custo real"
        actions={
          <button className="btn-primary" onClick={newJob}>
            <Plus size={16} /> Registrar impressão
          </button>
        }
      />
      {reviewCount > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm">
          <AlertCircle className="shrink-0 text-warn" size={20} />
          <span>
            <b>{reviewCount}</b> impressão(ões) detectadas pela ponte aguardando revisão — confirme os carretéis e gramas usados para descontar do estoque.
          </span>
        </div>
      )}
      <div className="mb-4">
        <Tabs
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'all', label: 'Todas' },
            { value: 'review', label: `Revisar (${reviewCount})` },
            { value: 'done', label: 'Concluídas' },
            { value: 'failed', label: 'Falhas' },
          ]}
        />
      </div>
      {jobs.loading ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon={<ScrollText size={40} />} title="Nenhuma impressão" text="Registre impressões manualmente ou ligue a ponte para detectar automaticamente." />
      ) : (
        <div className="card divide-y divide-line">
          {list.map((j) => {
            const pr = printers.rows.find((p) => p.id === j.printer_id);
            const prod = products.rows.find((p) => p.id === j.product_id);
            const totalG = j.usage.reduce((a, u) => a + Number(u.grams || 0), 0);
            return (
              <div key={j.id} className={clsx('flex flex-wrap items-center gap-3 px-4 py-3', j.status === 'review' && 'bg-warn/5')}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={clsx('chip', STATUS[j.status].cls)}>{STATUS[j.status].label}</span>
                    <span className="truncate font-medium">{j.name || prod?.name || `Impressão #${j.id}`}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {dateTime(j.started_at)} · {duration(j.duration_min)} · {pr?.name ?? 'sem impressora'}
                    {prod ? ` · ${j.quantity}× ${prod.name}` : ''}
                    {j.source === 'bridge' ? ' · auto' : ''}
                  </div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-semibold">{grams(totalG)}</div>
                  <div className="text-xs text-muted">{money(j.cost)}</div>
                </div>
                <div className="flex">
                  {j.status === 'review' ? (
                    <button className="btn-primary py-1.5" onClick={() => setEditing(j)}>
                      <CheckCircle2 size={15} /> Revisar
                    </button>
                  ) : (
                    <button className="btn-icon" onClick={() => setEditing(j)}>
                      <Pencil size={16} />
                    </button>
                  )}
                  <button className="btn-icon hover:text-bad" onClick={() => remove(j)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <JobForm
        job={editing}
        onClose={() => setEditing(null)}
        onSaved={reloadAll}
        printers={printers.rows}
        products={products.rows}
        spools={spools.rows}
      />
    </>
  );
}

function toLocalInput(iso?: string | null) {
  const d = iso ? new Date(iso) : new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function JobForm({
  job,
  onClose,
  onSaved,
  printers,
  products,
  spools,
}: {
  job: Partial<PrintJob> | null;
  onClose: () => void;
  onSaved: () => void;
  printers: Printer[];
  products: Product[];
  spools: Spool[];
}) {
  const toast = useToast();
  const { settings } = useApp();
  const [f, setF] = useState<Partial<PrintJob>>({});
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<PrintJob>) => setF((o) => ({ ...o, ...p }));
  const activeSpools = useMemo(() => spools.filter((s) => !s.archived || f.usage?.some((u) => u.spool_id === s.id)), [spools, f.usage]);

  useEffect(() => {
    if (!job) return;
    const next: Partial<PrintJob> = { ...job };
    // Revisão vinda da ponte: sugere os carretéis dos slots usados
    if (job.status === 'review' && (!job.usage || job.usage.length === 0)) {
      const slots = job.meta?.slots_used ?? [];
      const est = job.meta?.estimated_grams ?? 0;
      next.usage = slots
        .map((sl) => spools.find((s) => s.printer_id === job.printer_id && s.slot === sl))
        .filter(Boolean)
        .map((s) => ({ spool_id: s!.id, grams: slots.length === 1 ? Math.round(est) : 0 }));
      next.status = job.meta?.result === 'finished' ? 'done' : 'failed';
    }
    setF(next);
  }, [job, spools]);

  function pickProduct(id: number | null) {
    const prod = products.find((p) => p.id === id);
    const patch: Partial<PrintJob> = { product_id: id };
    if (prod?.calc && (!f.usage || f.usage.length === 0 || f.usage.every((u) => !u.grams))) {
      const c = prod.calc;
      const units = Math.max(1, Number(c.units ?? 1));
      const factor = (f.quantity ?? 1) / units;
      patch.name = f.name || prod.name;
      patch.duration_min = Math.round(((Number(c.print_h ?? 0) * 60 + Number(c.print_m ?? 0)) * factor) || f.duration_min || 0);
      patch.usage = (c.filaments ?? []).map((line) => {
        const candidates = spools.filter((s) => !s.archived && s.filament_id === line.filament_id);
        const s =
          candidates.find((x) => x.printer_id === (f.printer_id ?? c.printer_id)) ??
          candidates.sort((a, b) => remaining(a) - remaining(b))[0];
        return { spool_id: s?.id ?? 0, grams: Math.round(Number(line.grams) * factor) };
      });
      if (!f.printer_id && c.printer_id) patch.printer_id = c.printer_id;
    }
    set(patch);
  }

  const usage = f.usage ?? [];
  const setUsage = (i: number, p: Partial<Usage>) => set({ usage: usage.map((u, k) => (k === i ? { ...u, ...p } : u)) });

  async function submit() {
    if (!job) return;
    const lines = usage.filter((u) => u.spool_id && u.grams);
    if (usage.some((u) => u.grams && !u.spool_id)) return toast('Escolha o carretel de cada linha de consumo', 'bad');
    setBusy(true);
    try {
      const old = job.id ? (job as PrintJob) : null;
      // 1) desfaz o efeito anterior
      if (old?.usage_applied) {
        for (const u of old.usage) await consumeSpool(u.spool_id, -u.grams);
        if (old.status === 'done' && old.product_id) await adjustStock(old.product_id, -old.quantity);
      }
      // 2) aplica o novo
      const final = f.status === 'done' || f.status === 'failed';
      if (final) {
        for (const u of lines) await consumeSpool(u.spool_id, u.grams);
        if (f.status === 'done' && f.product_id) await adjustStock(f.product_id, f.quantity ?? 1);
      }
      const printer = printers.find((p) => p.id === f.printer_id);
      const cost = jobCost({
        usage: lines.map((u) => {
          const s = spools.find((x) => x.id === u.spool_id);
          return { grams: u.grams, price_kg: s ? spoolPriceKg(s) : 0 };
        }),
        minutes: Number(f.duration_min || 0),
        printer,
        energy_price: settings.energy_price,
      });
      await saveRow('print_jobs', {
        ...f,
        usage: lines,
        usage_applied: final,
        cost,
        finished_at: f.finished_at ?? (final ? new Date(new Date(f.started_at ?? Date.now()).getTime() + Number(f.duration_min || 0) * 60000).toISOString() : null),
      });
      toast(final ? 'Impressão salva e estoque atualizado' : 'Impressão salva');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    setBusy(false);
  }

  const totalG = usage.reduce((a, u) => a + Number(u.grams || 0), 0);

  return (
    <Modal
      open={!!job}
      onClose={onClose}
      title={job?.status === 'review' ? 'Revisar impressão detectada' : f.id ? 'Editar impressão' : 'Registrar impressão'}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy}>
            {f.status === 'done' || f.status === 'failed' ? 'Salvar e descontar' : 'Salvar'}
          </button>
        </>
      }
    >
      {job?.status === 'review' && (
        <div className="mb-4 rounded-xl bg-card2 p-3 text-sm">
          Detectada automaticamente: <b>{job.meta?.file || job.name}</b> — resultado <b>{job.meta?.result === 'finished' ? 'concluída' : job.meta?.result === 'cancelled' ? 'cancelada' : 'falhou'}</b>.
          {job.meta?.slots_used?.length ? ` Slots usados: ${job.meta.slots_used.join(', ')}.` : ''}
          {job.meta?.estimated_grams ? ` Estimativa da impressora: ${grams(job.meta.estimated_grams)}.` : ''} Confira o consumo (o fatiador mostra os gramas).
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Nome" className="col-span-2 sm:col-span-3">
          <input className="input" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder="Ex: Vaso geométrico 15cm" />
        </Field>
        <Field label="Produto (opcional)" hint="Preenche consumo e soma ao estoque">
          <select className="input" value={f.product_id ?? ''} onChange={(e) => pickProduct(e.target.value ? Number(e.target.value) : null)}>
            <option value="">—</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Peças produzidas">
          <NumInput value={f.quantity} onChange={(v) => set({ quantity: Math.max(1, Math.round(v ?? 1)) })} />
        </Field>
        <Field label="Impressora">
          <select className="input" value={f.printer_id ?? ''} onChange={(e) => set({ printer_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">—</option>
            {printers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Início">
          <input className="input" type="datetime-local" value={toLocalInput(f.started_at)} onChange={(e) => set({ started_at: new Date(e.target.value).toISOString() })} />
        </Field>
        <Field label="Duração">
          <NumInput value={f.duration_min} onChange={(v) => set({ duration_min: v ?? 0 })} suffix="min" />
        </Field>
        <Field label="Resultado">
          <select className="input" value={f.status} onChange={(e) => set({ status: e.target.value as PrintJob['status'] })}>
            <option value="done">Concluída (soma ao estoque)</option>
            <option value="failed">Falhou (só desconta filamento)</option>
            <option value="printing">Imprimindo (não desconta ainda)</option>
          </select>
        </Field>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold">Consumo de filamento · {grams(totalG)}</span>
          <button className="btn px-2.5 py-1 text-xs" onClick={() => set({ usage: [...usage, { spool_id: 0, grams: 0 }] })}>
            <Plus size={14} /> Carretel
          </button>
        </div>
        <div className="space-y-2">
          {usage.length === 0 && <p className="text-sm text-muted">Adicione os carretéis usados e os gramas (veja no fatiador).</p>}
          {usage.map((u, i) => {
            const s = spools.find((x) => x.id === u.spool_id);
            return (
              <div key={i} className="flex items-center gap-2">
                <ColorDot hex={s?.filament?.color_hex} size={22} />
                <select className="input min-w-0 flex-1" value={u.spool_id || ''} onChange={(e) => setUsage(i, { spool_id: Number(e.target.value) })}>
                  <option value="">Escolha o carretel…</option>
                  {activeSpools.map((x) => (
                    <option key={x.id} value={x.id}>
                      #{x.id} {spoolLabel(x)} · {grams(remaining(x))}
                      {x.printer_id ? ` · slot ${x.slot ?? '?'}` : ''}
                    </option>
                  ))}
                </select>
                <NumInput className="w-28" value={u.grams} onChange={(v) => setUsage(i, { grams: v ?? 0 })} suffix="g" />
                <button className="btn-icon" onClick={() => set({ usage: usage.filter((_, k) => k !== i) })}>
                  <X size={16} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <Field label="Observações" className="mt-4">
        <textarea className="input" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </Modal>
  );
}
