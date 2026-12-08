// =====================================================================
// PrintManager 3D — Ponte local das impressoras
//
// Roda em um computador/Raspberry na MESMA rede das impressoras.
// - Bambu Lab (A1, P1, X1): MQTT local na porta 8883 (modo LAN + modo desenvolvedor)
// - Flashforge AD5X / Adventurer 5M: API HTTP local na porta 8898
// Lê o cadastro das impressoras no Supabase (IP, serial, código), envia o status
// ao vivo e registra cada impressão terminada para você revisar no app.
// =====================================================================
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import mqtt from 'mqtt';

const DEBUG = process.argv.includes('--debug');
const FF_POLL = Number(process.env.FLASHFORGE_POLL || 5) * 1000;

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error('❌ Configure SUPABASE_URL e SUPABASE_SERVICE_KEY no arquivo bridge/.env');
  process.exit(1);
}

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

const log = (name, ...a) => console.log(new Date().toLocaleTimeString('pt-BR'), `[${name}]`, ...a);

// ---------------------------------------------------------------------
// Acompanhamento de status e de impressões
// ---------------------------------------------------------------------
class Tracker {
  constructor(row) {
    this.row = row;
    this.jobId = row.active_job_id ?? null;
    this.slotsUsed = new Set();
    this.estGrams = 0;
    this.lastPush = 0;
    this.lastState = null;
    this.queue = Promise.resolve();
  }

  update(status) {
    // fila para não criar impressões duplicadas com mensagens simultâneas
    this.queue = this.queue.then(() => this._update(status)).catch((e) => log(this.row.name, '⚠', e.message));
    return this.queue;
  }

  async _update(status) {
    const printing = status.state === 'printing' || status.state === 'paused';
    if (printing) {
      if (status.estimated_grams) this.estGrams = status.estimated_grams;
      if (!this.jobId) await this.startJob(status);
      if (status.active_slot && !this.slotsUsed.has(status.active_slot)) {
        this.slotsUsed.add(status.active_slot);
        await this.saveMeta();
      }
    } else if (this.jobId && ['finished', 'failed', 'idle'].includes(status.state)) {
      await this.endJob(status);
    }

    const now = Date.now();
    if (status.state !== this.lastState || now - this.lastPush > 10_000) {
      this.lastPush = now;
      if (status.state !== this.lastState) log(this.row.name, `estado: ${status.state}${status.file ? ' · ' + status.file : ''}`);
      this.lastState = status.state;
      const { estimated_grams, ...pub } = status;
      const { error } = await sb
        .from('printers')
        .update({ status: pub, status_updated_at: new Date().toISOString() })
        .eq('id', this.row.id);
      if (error) log(this.row.name, '⚠ erro ao salvar status:', error.message);
    }
  }

  async startJob(status) {
    const { data, error } = await sb
      .from('print_jobs')
      .insert({
        user_id: this.row.user_id,
        name: status.file || 'Impressão',
        printer_id: this.row.id,
        status: 'printing',
        started_at: new Date().toISOString(),
        source: 'bridge',
        usage: [],
        meta: { file: status.file, slots_used: status.active_slot ? [status.active_slot] : [] },
      })
      .select('id')
      .single();
    if (error) throw new Error('criar impressão: ' + error.message);
    this.jobId = data.id;
    this.slotsUsed = new Set(status.active_slot ? [status.active_slot] : []);
    this.estGrams = status.estimated_grams || 0;
    await sb.from('printers').update({ active_job_id: data.id }).eq('id', this.row.id);
    log(this.row.name, `▶ impressão iniciada (#${data.id})`);
  }

  async saveMeta() {
    if (!this.jobId) return;
    const { data: job } = await sb.from('print_jobs').select('meta').eq('id', this.jobId).maybeSingle();
    if (!job) return;
    const prev = job.meta?.slots_used ?? [];
    const slots = Array.from(new Set([...prev, ...this.slotsUsed]));
    this.slotsUsed = new Set(slots);
    await sb.from('print_jobs').update({ meta: { ...job.meta, slots_used: slots } }).eq('id', this.jobId);
  }

  async endJob(status) {
    const id = this.jobId;
    const { data: job } = await sb.from('print_jobs').select('started_at, meta, status').eq('id', id).maybeSingle();
    if (job && job.status === 'printing') {
      const minutes = Math.max(0, (Date.now() - new Date(job.started_at).getTime()) / 60000);
      const result = status.state === 'finished' ? 'finished' : status.state === 'failed' ? 'failed' : 'cancelled';
      const slots = Array.from(new Set([...(job.meta?.slots_used ?? []), ...this.slotsUsed]));
      await sb
        .from('print_jobs')
        .update({
          status: 'review',
          finished_at: new Date().toISOString(),
          duration_min: Math.round(minutes),
          meta: { ...job.meta, result, slots_used: slots, ...(this.estGrams ? { estimated_grams: this.estGrams } : {}) },
        })
        .eq('id', id);
      log(this.row.name, `■ impressão #${id} terminou (${result}, ${Math.round(minutes)} min) — revise no app`);
    }
    await sb.from('printers').update({ active_job_id: null }).eq('id', this.row.id);
    this.jobId = null;
    this.slotsUsed = new Set();
    this.estGrams = 0;
  }
}

// ---------------------------------------------------------------------
// Bambu Lab — MQTT local
// ---------------------------------------------------------------------
const BAMBU_STATES = {
  IDLE: 'idle',
  PREPARE: 'printing',
  SLICING: 'printing',
  RUNNING: 'printing',
  PAUSE: 'paused',
  FINISH: 'finished',
  FAILED: 'failed',
};

function deepMerge(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (!target[k] || typeof target[k] !== 'object') target[k] = {};
      deepMerge(target[k], v);
    } else target[k] = v;
  }
  return target;
}

function parseBambu(p) {
  const units = p.ams?.ams ?? [];
  const multi = units.length > 1;
  const slots = [];
  for (const u of units) {
    for (const t of u.tray ?? []) {
      const id = multi ? `${Number(u.id) + 1}-${Number(t.id) + 1}` : `${Number(t.id) + 1}`;
      slots.push({ id, type: t.tray_type || null, color: t.tray_color ? '#' + t.tray_color.slice(0, 6) : null, remain: t.remain ?? null, empty: !t.tray_type });
    }
  }
  if (p.vt_tray) {
    slots.push({ id: 'Ext', type: p.vt_tray.tray_type || null, color: p.vt_tray.tray_color ? '#' + p.vt_tray.tray_color.slice(0, 6) : null, remain: null });
  }
  let active = null;
  const now = Number(p.ams?.tray_now ?? 255);
  if (now === 254) active = 'Ext';
  else if (now < 254) active = multi ? `${Math.floor(now / 4) + 1}-${(now % 4) + 1}` : `${(now % 4) + 1}`;
  else if (!units.length) active = 'Ext';

  const state = BAMBU_STATES[p.gcode_state] ?? 'idle';
  return {
    state,
    raw_state: p.gcode_state,
    progress: p.mc_percent,
    file: p.subtask_name || p.gcode_file || undefined,
    remaining_min: p.mc_remaining_time,
    nozzle: p.nozzle_temper,
    nozzle_target: p.nozzle_target_temper,
    bed: p.bed_temper,
    bed_target: p.bed_target_temper,
    chamber: p.chamber_temper,
    layer: p.layer_num,
    total_layers: p.total_layer_num,
    slots,
    active_slot: active,
    error: state === 'failed' && p.print_error ? `Erro ${Number(p.print_error).toString(16).toUpperCase()}` : null,
  };
}

function startBambu(row, tracker) {
  const c = row.connection;
  const client = mqtt.connect(`mqtts://${c.ip}:8883`, {
    username: 'bblp',
    password: c.access_code,
    rejectUnauthorized: false,
    reconnectPeriod: 10_000,
    connectTimeout: 15_000,
    clientId: 'pm3d_' + Math.random().toString(16).slice(2, 10),
  });
  const state = {};
  const pushall = () =>
    client.publish(`device/${c.serial}/request`, JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall', version: 1, push_target: 1 } }));

  client.on('connect', () => {
    log(row.name, '✔ conectado (MQTT)');
    client.subscribe(`device/${c.serial}/report`);
    pushall();
  });
  client.on('message', (_topic, buf) => {
    let msg;
    try {
      msg = JSON.parse(buf.toString());
    } catch {
      return;
    }
    if (!msg.print) return;
    deepMerge(state, msg.print);
    if (DEBUG) console.log(JSON.stringify(msg.print).slice(0, 600));
    tracker.update(parseBambu(state));
  });
  client.on('error', (e) => log(row.name, '⚠ MQTT:', e.message));
  client.on('close', () => tracker.update({ state: 'offline' }));

  // A1/P1 mandam só alterações: pede o estado completo de tempos em tempos
  const refresh = setInterval(() => client.connected && pushall(), 5 * 60_000);
  return () => {
    clearInterval(refresh);
    client.end(true);
  };
}

// ---------------------------------------------------------------------
// Flashforge AD5X / 5M — HTTP local
// ---------------------------------------------------------------------
function parseFlashforge(d) {
  const s = String(d.status ?? '').toLowerCase();
  let state = 'idle';
  if (/print|heat/.test(s)) state = 'printing';
  else if (/paus/.test(s)) state = 'paused';
  else if (/complet|finish/.test(s)) state = 'finished';
  else if (/error|fail/.test(s)) state = 'failed';

  const station = d.matlStationInfo;
  const slots = (station?.slotInfos ?? []).map((x) => ({
    id: String(x.slotId),
    type: x.materialName || null,
    color: x.materialColor || null,
    empty: !x.hasFilament,
  }));
  if (d.indepMatlInfo) slots.push({ id: 'Ext', type: d.indepMatlInfo.materialName || null, color: d.indepMatlInfo.materialColor || null });
  const cur = Number(station?.currentSlot ?? 0);
  const active = cur > 0 ? String(cur) : d.hasMatlStation === false || !station ? 'Ext' : null;

  let progress = Number(d.printProgress ?? 0);
  if (progress <= 1) progress *= 100;
  const grams = Number(d.estimatedRightWeight ?? d.estimatedWeight ?? d.estimatedLeftWeight ?? 0) || undefined;

  return {
    state,
    raw_state: d.status,
    progress: Math.round(progress),
    file: d.printFileName || undefined,
    remaining_min: d.estimatedTime !== undefined ? Math.round(Number(d.estimatedTime) / 60) : undefined,
    elapsed_min: d.printDuration !== undefined ? Math.round(Number(d.printDuration) / 60) : undefined,
    nozzle: d.rightTemp ?? d.nozzleTemp ?? d.leftTemp,
    nozzle_target: d.rightTargetTemp ?? d.nozzleTargetTemp ?? d.leftTargetTemp,
    bed: d.platTemp,
    bed_target: d.platTargetTemp,
    chamber: d.chamberTemp,
    layer: d.printLayer,
    total_layers: d.targetPrintLayer,
    slots,
    active_slot: active,
    estimated_grams: grams,
    error: state === 'failed' ? d.errorCode || 'Erro' : null,
  };
}

function startFlashforge(row, tracker) {
  const c = row.connection;
  let stopped = false;
  let online = null;
  const poll = async () => {
    if (stopped) return;
    try {
      const r = await fetch(`http://${c.ip}:8898/detail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serialNumber: c.serial, checkCode: c.check_code }),
        signal: AbortSignal.timeout(8000),
      });
      const j = await r.json();
      if (DEBUG) console.log(JSON.stringify(j, null, 2));
      if (!j.detail) throw new Error(j.message || `resposta sem "detail" (code ${j.code})`);
      if (online !== true) log(row.name, '✔ conectado (HTTP)');
      online = true;
      await tracker.update(parseFlashforge(j.detail));
    } catch (e) {
      if (online !== false) log(row.name, '⚠ sem resposta:', e.message);
      online = false;
      await tracker.update({ state: 'offline', error: e.message });
    }
    if (!stopped) setTimeout(poll, FF_POLL);
  };
  poll();
  return () => {
    stopped = true;
  };
}

// ---------------------------------------------------------------------
// Gerenciador: lê as impressoras do banco a cada minuto
// ---------------------------------------------------------------------
const workers = new Map(); // id -> { key, stop }

async function sync() {
  const { data, error } = await sb.from('printers').select('*');
  if (error) return log('ponte', '⚠ erro ao ler impressoras:', error.message);
  const seen = new Set();
  for (const row of data) {
    const c = row.connection || {};
    const ok =
      c.enabled &&
      c.ip &&
      c.serial &&
      ((row.kind === 'bambu' && c.access_code) || (row.kind === 'flashforge' && c.check_code));
    if (!ok) continue;
    seen.add(row.id);
    const key = JSON.stringify([row.kind, c.ip, c.serial, c.access_code, c.check_code]);
    const cur = workers.get(row.id);
    if (cur?.key === key) {
      cur.tracker.row = { ...cur.tracker.row, name: row.name };
      continue;
    }
    cur?.stop();
    const tracker = new Tracker(row);
    const stop = row.kind === 'bambu' ? startBambu(row, tracker) : startFlashforge(row, tracker);
    workers.set(row.id, { key, stop, tracker });
    log(row.name, `iniciando (${row.kind} @ ${c.ip})`);
  }
  for (const [id, w] of workers) {
    if (!seen.has(id)) {
      w.stop();
      workers.delete(id);
      log('ponte', `impressora ${id} removida/desativada`);
    }
  }
  if (workers.size === 0) log('ponte', 'nenhuma impressora com integração ativa — configure em Impressoras > editar no app');
}

log('ponte', 'PrintManager 3D — ponte das impressoras iniciada');
await sync();
setInterval(sync, 60_000);

process.on('SIGINT', () => {
  for (const w of workers.values()) w.stop();
  process.exit(0);
});
