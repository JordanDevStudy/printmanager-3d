'use client';
import { ArrowLeft, Printer } from 'lucide-react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Loading } from '@/components/ui';
import { grams } from '@/lib/format';
import { SPOOL_SELECT } from '@/lib/spool';
import { supabase } from '@/lib/supabase';
import type { Spool } from '@/lib/types';

type Label = { spool: Spool; qr: string };

export default function LabelsPage() {
  const [labels, setLabels] = useState<Label[] | null>(null);
  const [size, setSize] = useState<'small' | 'large'>('small');
  const [showWeight, setShowWeight] = useState(true);

  useEffect(() => {
    (async () => {
      const ids = (new URLSearchParams(window.location.search).get('ids') ?? '')
        .split(',')
        .map(Number)
        .filter(Boolean);
      if (!ids.length) return setLabels([]);
      const { data } = await supabase.from('spools').select(SPOOL_SELECT).in('id', ids);
      const out: Label[] = [];
      for (const s of (data ?? []) as Spool[]) {
        const qr = await QRCode.toDataURL(`${window.location.origin}/spools/${s.id}`, { margin: 0, width: 240 });
        out.push({ spool: s, qr });
      }
      setLabels(out);
    })();
  }, []);

  if (!labels) return <Loading />;
  const w = size === 'small' ? '62mm' : '90mm';
  const h = size === 'small' ? '29mm' : '40mm';

  return (
    <>
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/spools" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
          <ArrowLeft size={16} /> Carretéis
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto" value={size} onChange={(e) => setSize(e.target.value as 'small' | 'large')}>
            <option value="small">62 × 29 mm</option>
            <option value="large">90 × 40 mm</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showWeight} onChange={(e) => setShowWeight(e.target.checked)} /> Peso
          </label>
          <button className="btn-primary" onClick={() => window.print()}>
            <Printer size={16} /> Imprimir
          </button>
        </div>
      </div>
      <p className="no-print mb-4 text-sm text-muted">
        Aponte a câmera do celular para o QR code para abrir o carretel e registrar uso direto da bancada.
      </p>
      <div className="flex flex-wrap gap-2">
        {labels.map(({ spool: s, qr }) => {
          const f = s.filament;
          return (
            <div
              key={s.id}
              className="flex items-center gap-2 overflow-hidden rounded-md border border-black/30 bg-white p-[2mm] text-black"
              style={{ width: w, height: h, breakInside: 'avoid' }}
            >
              <img src={qr} alt="" style={{ height: '100%', aspectRatio: '1' }} />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-center gap-1">
                  <span className="inline-block h-3 w-3 rounded-full border border-black/40" style={{ background: f?.color_hex ?? '#fff' }} />
                  <b style={{ fontSize: size === 'small' ? 10 : 13 }}>
                    #{s.id} · {f?.material}
                  </b>
                </div>
                <div className="truncate font-semibold" style={{ fontSize: size === 'small' ? 11 : 15 }}>
                  {f?.name}
                </div>
                <div className="truncate" style={{ fontSize: size === 'small' ? 9 : 11 }}>
                  {f?.vendor?.name}
                </div>
                <div style={{ fontSize: size === 'small' ? 9 : 11 }}>
                  {f?.extruder_temp ? `${f.extruder_temp}°C` : ''} {f?.bed_temp ? `/ ${f.bed_temp}°C` : ''}
                  {showWeight ? ` · ${grams(s.initial_weight)}` : ''}
                </div>
                {s.lot_nr && <div style={{ fontSize: 8 }}>Lote {s.lot_nr}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
