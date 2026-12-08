'use client';
import { FileJson, PlugZap, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useToast } from '@/components/ui';
import { importSpoolman, parseSpoolman, type SpoolmanData } from '@/lib/spoolman';

export function SpoolmanImport() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<SpoolmanData | null>(null);
  const [jsons, setJsons] = useState<{ name: string; json: unknown }[]>([]);
  const [busy, setBusy] = useState(false);
  const [ip, setIp] = useState('localhost:7912');

  async function read(files: FileList) {
    try {
      const added = await Promise.all([...files].map(async (f) => ({ name: f.name, json: JSON.parse(await f.text()) })));
      // soma com os arquivos já escolhidos (dá pra mandar spool.json e filament.json um de cada vez)
      const all = [...jsons.filter((j) => !added.some((a) => a.name === j.name)), ...added];
      const d = parseSpoolman(all.map((j) => j.json));
      if (!d.spools.length && !d.filaments.length && !d.vendors.length) throw new Error('Nenhum dado do Spoolman encontrado nesse arquivo');
      setJsons(all);
      setData(d);
    } catch (e: any) {
      toast(e.message?.includes('JSON') ? 'Arquivo não é um JSON válido' : e.message, 'bad');
    }
    if (fileRef.current) fileRef.current.value = '';
  }

  /** Tenta ler direto do Spoolman (precisa estar no mesmo PC/rede e com CORS liberado). */
  async function fetchDirect() {
    setBusy(true);
    try {
      const get = async (p: string) => {
        // sem resposta em 8s = desiste (o navegador às vezes fica preso esperando a rede local)
        const r = await fetch(`${base}/${p}`, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      };
      const d = parseSpoolman([await get('spool'), await get('filament')]);
      if (!d.spools.length && !d.filaments.length) throw new Error('vazio');
      setData(d);
    } catch {
      toast('Não consegui ler direto do Spoolman. Use o modo pelo arquivo (passos abaixo).', 'bad');
    }
    setBusy(false);
  }

  async function run() {
    if (!data) return;
    setBusy(true);
    try {
      const r = await importSpoolman(data);
      toast(`Importado: ${r.spools} carretéis, ${r.filaments} filamentos, ${r.vendors} fabricantes${r.skipped ? ` (${r.skipped} já existiam)` : ''}`);
      setData(null);
      setJsons([]);
    } catch (e: any) {
      toast(e.message, 'bad');
    }
    setBusy(false);
  }

  const base = `http://${ip.trim() || 'IP-DO-SPOOLMAN:7912'}/api/v1`;

  return (
    <div className="card space-y-3 p-5">
      <h2 className="font-semibold">Importar do Spoolman</h2>
      <p className="text-sm text-muted">Traga seus carretéis, filamentos e fabricantes cadastrados no Spoolman.</p>
      <button className="btn" disabled={busy} onClick={fetchDirect}>
        <PlugZap size={16} /> Buscar direto do Spoolman
      </button>
      <p className="text-xs text-muted">
        Funciona se o Spoolman estiver aberto neste computador e com a variável <code>SPOOLMAN_CORS_ORIGIN</code> liberando este site. Se não der, use o arquivo:
      </p>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
        <li>
          Endereço do seu Spoolman:{' '}
          <input className="input mt-1 h-8 w-48 py-0 text-sm" value={ip} onChange={(e) => setIp(e.target.value)} />
        </li>
        <li>
          Neste computador, abra{' '}
          <a className="text-accent underline break-all" href={`${base}/spool`} target="_blank" rel="noreferrer">
            {base}/spool
          </a>{' '}
          e salve a página (Ctrl+S) como <code>spool.json</code>.
        </li>
        <li>
          Opcional, para trazer filamentos sem carretel:{' '}
          <a className="text-accent underline break-all" href={`${base}/filament`} target="_blank" rel="noreferrer">
            {base}/filament
          </a>
          .
        </li>
        <li>Envie o(s) arquivo(s) abaixo.</li>
      </ol>
      <button className="btn" onClick={() => fileRef.current?.click()}>
        <Upload size={16} /> Escolher arquivo(s)
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" multiple hidden onChange={(e) => e.target.files?.length && read(e.target.files)} />
      {data && (
        <div className="space-y-3 rounded-xl border border-line bg-card2 p-3">
          <div className="flex items-center gap-2 text-sm">
            <FileJson size={16} className="text-accent" />
            Encontrado: <b>{data.spools.length}</b> carretéis, <b>{data.filaments.length}</b> filamentos, <b>{data.vendors.length}</b> fabricantes
          </div>
          {jsons.length > 0 && (
            <p className="text-xs text-muted">
              Arquivos: {jsons.map((j) => j.name).join(', ')}
              {jsons.length === 1 && ' — pode adicionar o outro arquivo também'}
            </p>
          )}
          <p className="text-xs text-muted">Pode importar de novo depois: o que já foi importado é pulado.</p>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={busy} onClick={run}>
              {busy ? 'Importando…' : 'Importar'}
            </button>
            <button className="btn" disabled={busy} onClick={() => (setData(null), setJsons([]))}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
