'use client';
import { ArrowLeft, Minus, Pencil, QrCode } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { SpoolForm, UseSpoolModal } from '@/components/forms';
import { Bar, ColorDot, Empty, Loading } from '@/components/ui';
import { useRows } from '@/lib/data';
import { date, dateTime, grams, money, num } from '@/lib/format';
import { FILAMENT_SELECT, SPOOL_SELECT, gramsToMeters, remaining, remainingPct, spoolPriceKg } from '@/lib/spool';
import { supabase } from '@/lib/supabase';
import type { Filament, Printer, PrintJob, Spool } from '@/lib/types';

export default function SpoolDetail() {
  const { id } = useParams<{ id: string }>();
  const [spool, setSpool] = useState<Spool | null | undefined>(undefined);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [useOpen, setUseOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const filaments = useRows<Filament>('filaments', FILAMENT_SELECT, { column: 'name', ascending: true });
  const printers = useRows<Printer>('printers', '*', { column: 'name', ascending: true });

  const load = useCallback(async () => {
    const { data } = await supabase.from('spools').select(SPOOL_SELECT).eq('id', Number(id)).maybeSingle();
    setSpool((data as Spool) ?? null);
    const { data: j } = await supabase
      .from('print_jobs')
      .select('*')
      .contains('usage', [{ spool_id: Number(id) }])
      .order('started_at', { ascending: false })
      .limit(30);
    setJobs((j ?? []) as PrintJob[]);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (spool === undefined) return <Loading />;
  if (spool === null) return <Empty title="Carretel não encontrado" />;

  const f = spool.filament;
  const rem = remaining(spool);
  const pk = spoolPriceKg(spool);
  const printer = printers.rows.find((p) => p.id === spool.printer_id);

  const info: [string, React.ReactNode][] = [
    ['Fabricante', f?.vendor?.name ?? '—'],
    ['Material', f?.material],
    ['Diâmetro / densidade', `${f?.diameter} mm · ${f?.density} g/cm³`],
    ['Temperaturas', `${f?.extruder_temp ?? '—'}°C bico · ${f?.bed_temp ?? '—'}°C mesa`],
    ['Peso inicial', grams(spool.initial_weight)],
    ['Usado', grams(spool.used_weight)],
    ['Carretel vazio', spool.spool_weight ?? f?.spool_weight ? grams(spool.spool_weight ?? f?.spool_weight) : '—'],
    ['Preço / kg', pk ? money(pk) : '—'],
    ['Valor restante', money((rem / 1000) * pk)],
    ['Local', spool.location ?? '—'],
    ['Impressora', printer ? `${printer.name}${spool.slot ? ' · slot ' + spool.slot : ''}` : '—'],
    ['Lote', spool.lot_nr ?? '—'],
    ['Cadastrado', date(spool.created_at)],
    ['Primeiro uso', dateTime(spool.first_used)],
    ['Último uso', dateTime(spool.last_used)],
  ];

  return (
    <>
      <Link href="/spools" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft size={16} /> Carretéis
      </Link>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="card p-5">
          <div className="flex items-center gap-4">
            <ColorDot hex={f?.color_hex} multi={f?.multi_color_hexes} size={64} />
            <div className="min-w-0">
              <div className="text-xs text-muted">Carretel #{spool.id}{spool.archived ? ' · arquivado' : ''}</div>
              <h1 className="truncate text-2xl font-bold">{f?.name}</h1>
              <div className="text-sm text-muted">
                {f?.vendor?.name} · {f?.material}
              </div>
            </div>
          </div>
          <div className="mt-6">
            <div className="mb-2 flex items-end justify-between">
              <div>
                <div className="text-4xl font-bold">{grams(rem)}</div>
                <div className="text-sm text-muted">{num(gramsToMeters(rem, f?.density, f?.diameter), 1)} metros restantes</div>
              </div>
              <div className="text-2xl font-semibold text-muted">{num(remainingPct(spool))}%</div>
            </div>
            <Bar value={remainingPct(spool)} className="h-3" />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <button className="btn-primary py-3" onClick={() => setUseOpen(true)}>
              <Minus size={16} /> Usar / pesar
            </button>
            <button className="btn py-3" onClick={() => setEditOpen(true)}>
              <Pencil size={16} /> Editar
            </button>
            <Link className="btn py-3" href={`/spools/labels?ids=${spool.id}`}>
              <QrCode size={16} /> Etiqueta
            </Link>
          </div>
          {spool.comment && <p className="mt-4 rounded-xl bg-card2 p-3 text-sm">{spool.comment}</p>}
        </div>
        <div className="card divide-y divide-line">
          {info.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="text-muted">{k}</span>
              <span className="text-right font-medium">{v}</span>
            </div>
          ))}
        </div>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Impressões com este carretel</h2>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma impressão registrada ainda.</p>
      ) : (
        <div className="card divide-y divide-line">
          {jobs.map((j) => {
            const u = j.usage.find((x) => x.spool_id === spool.id);
            return (
              <div key={j.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{j.name || `Impressão #${j.id}`}</div>
                  <div className="text-xs text-muted">{dateTime(j.finished_at ?? j.started_at)}</div>
                </div>
                <span className="font-semibold">{grams(u?.grams)}</span>
              </div>
            );
          })}
        </div>
      )}

      <UseSpoolModal spool={useOpen ? spool : null} onClose={() => setUseOpen(false)} onSaved={load} />
      <SpoolForm
        open={editOpen}
        onClose={() => setEditOpen(false)}
        spool={spool}
        filaments={filaments.rows}
        printers={printers.rows}
        locations={[]}
        onSaved={load}
      />
    </>
  );
}
