'use client';
import { supabase } from './supabase';
import { normalizeHex } from './spool';

/**
 * Importação do Spoolman (https://github.com/Donkie/Spoolman).
 * Aceita os JSON da API (/api/v1/spool, /api/v1/filament, /api/v1/vendor)
 * e também o export (/api/v1/export/...?fmt=json, com chaves "filament.vendor.name").
 */

type Any = Record<string, any>;

export type SpoolmanData = { vendors: Any[]; filaments: Any[]; spools: Any[] };
export type ImportResult = { vendors: number; filaments: number; spools: number; skipped: number };

/** "filament.vendor.name": "X" → { filament: { vendor: { name: "X" } } } */
function unflatten(o: Any): Any {
  if (!Object.keys(o).some((k) => k.includes('.'))) return o;
  const out: Any = {};
  for (const [k, v] of Object.entries(o)) {
    const parts = k.split('.');
    let cur = out;
    parts.slice(0, -1).forEach((p) => (cur = cur[p] ??= {}));
    cur[parts[parts.length - 1]] = v;
  }
  return out;
}

/** Junta um ou mais arquivos JSON e separa fabricantes, filamentos e carretéis. */
export function parseSpoolman(jsons: unknown[]): SpoolmanData {
  const vendors = new Map<number, Any>();
  const filaments = new Map<number, Any>();
  const spools = new Map<number, Any>();
  const addVendor = (v: Any | null | undefined) => v?.id != null && v.name && vendors.set(v.id, v);
  const addFilament = (f: Any | null | undefined) => {
    if (f?.id == null) return;
    filaments.set(f.id, f);
    addVendor(f.vendor);
  };

  for (const json of jsons) {
    const list = Array.isArray(json) ? json : (json as Any)?.items ?? [json];
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const item = unflatten(raw as Any);
      if (item.filament && typeof item.filament === 'object') {
        spools.set(item.id, item);
        addFilament(item.filament);
      } else if ('material' in item || 'density' in item || 'diameter' in item) {
        addFilament(item);
      } else if (item.name) {
        addVendor(item);
      }
    }
  }
  return { vendors: [...vendors.values()], filaments: [...filaments.values()], spools: [...spools.values()] };
}

const num = (v: any) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));

function filamentName(f: Any) {
  if (f.name) return String(f.name);
  return [f.material, normalizeHex(f.color_hex)].filter(Boolean).join(' ') || 'Filamento';
}

/** Grava no Supabase. Pode rodar de novo: o que já foi importado é pulado. */
export async function importSpoolman(data: SpoolmanData): Promise<ImportResult> {
  const res: ImportResult = { vendors: 0, filaments: 0, spools: 0, skipped: 0 };

  // ---- Fabricantes (casa pelo nome) ----
  const { data: curVendors, error: e1 } = await supabase.from('vendors').select('id, name');
  if (e1) throw new Error(e1.message);
  const vendorByName = new Map((curVendors ?? []).map((v) => [String(v.name).trim().toLowerCase(), v.id as number]));
  const vendorId = new Map<number, number>(); // id Spoolman → id aqui
  for (const v of data.vendors) {
    const key = String(v.name).trim().toLowerCase();
    let id = vendorByName.get(key);
    if (!id) {
      const { data: row, error } = await supabase
        .from('vendors')
        .insert({ name: String(v.name).trim(), empty_spool_weight: num(v.empty_spool_weight), comment: v.comment || null })
        .select('id')
        .single();
      if (error) throw new Error(`Fabricante "${v.name}": ${error.message}`);
      id = row.id as number;
      vendorByName.set(key, id);
      res.vendors++;
    }
    vendorId.set(v.id, id);
  }

  // ---- Filamentos (marcados com external_id = "spoolman:<id>") ----
  const { data: curFil, error: e2 } = await supabase.from('filaments').select('id, external_id').like('external_id', 'spoolman:%');
  if (e2) throw new Error(e2.message);
  const filByExt = new Map((curFil ?? []).map((f) => [f.external_id as string, f.id as number]));
  const filamentId = new Map<number, number>();
  for (const f of data.filaments) {
    const ext = `spoolman:${f.id}`;
    let id = filByExt.get(ext);
    if (!id) {
      const multi = f.multi_color_hexes
        ? String(f.multi_color_hexes)
            .split(',')
            .map((h) => normalizeHex(h)?.slice(1))
            .filter(Boolean)
            .join(',')
        : null;
      const { data: row, error } = await supabase
        .from('filaments')
        .insert({
          vendor_id: f.vendor?.id != null ? vendorId.get(f.vendor.id) ?? null : null,
          name: filamentName(f),
          material: f.material || 'PLA',
          color_hex: normalizeHex(f.color_hex),
          multi_color_hexes: multi || null,
          diameter: num(f.diameter) ?? 1.75,
          density: num(f.density) ?? 1.24,
          weight: num(f.weight),
          spool_weight: num(f.spool_weight),
          price: num(f.price),
          extruder_temp: num(f.settings_extruder_temp),
          bed_temp: num(f.settings_bed_temp),
          article_number: f.article_number || null,
          external_id: ext,
          comment: f.comment || null,
        })
        .select('id')
        .single();
      if (error) throw new Error(`Filamento "${filamentName(f)}": ${error.message}`);
      id = row.id as number;
      res.filaments++;
    } else res.skipped++;
    filamentId.set(f.id, id);
  }

  // ---- Carretéis (pula se já existe um do mesmo filamento com a mesma data de cadastro) ----
  const { data: curSpools, error: e3 } = await supabase.from('spools').select('filament_id, created_at');
  if (e3) throw new Error(e3.message);
  const seen = new Set((curSpools ?? []).map((s) => `${s.filament_id}|${new Date(s.created_at).getTime()}`));
  for (const s of data.spools) {
    const fid = filamentId.get(s.filament?.id);
    if (!fid) continue;
    const created = s.registered ? new Date(s.registered) : null;
    const key = created ? `${fid}|${created.getTime()}` : null;
    if (key && seen.has(key)) {
      res.skipped++;
      continue;
    }
    const initial = num(s.initial_weight) ?? num(s.filament?.weight) ?? 1000;
    const used = num(s.used_weight) ?? (num(s.remaining_weight) != null ? Math.max(0, initial - Number(s.remaining_weight)) : 0);
    const row: Any = {
      filament_id: fid,
      initial_weight: initial,
      used_weight: used,
      spool_weight: num(s.spool_weight),
      price: num(s.price),
      location: s.location || null,
      lot_nr: s.lot_nr || null,
      first_used: s.first_used || null,
      last_used: s.last_used || null,
      archived: !!s.archived,
      comment: s.comment || null,
    };
    if (created) row.created_at = created.toISOString();
    const { error } = await supabase.from('spools').insert(row);
    if (error) throw new Error(`Carretel #${s.id}: ${error.message}`);
    if (key) seen.add(key);
    res.spools++;
  }
  return res;
}
