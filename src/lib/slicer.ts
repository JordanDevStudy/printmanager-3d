import { metersToGrams } from './spool';
import type { Filament } from './types';

/**
 * Lê gramas, tempo e cores de um arquivo já fatiado, direto no navegador:
 *  - .gcode (OrcaSlicer, Bambu Studio, Flash Studio, PrusaSlicer, Cura)
 *  - .3mf fatiado (Bambu Studio / Orca: "Exportar arquivo da placa fatiada")
 */

export type SliceFilament = { grams: number; material: string | null; color: string | null };
export type SliceInfo = { name: string; minutes: number; plates: number; filaments: SliceFilament[] };

const NOT_SLICED = 'Esse arquivo ainda não foi fatiado. No fatiador, fatie e use "Exportar arquivo da placa fatiada" (.gcode.3mf) ou exporte o .gcode.';

/** "1d 2h 9m 6s" → minutos */
export function parseDuration(s: string): number {
  const get = (u: string) => Number(s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${u}(?![a-z])`, 'i'))?.[1] ?? 0);
  return get('d') * 1440 + get('h') * 60 + get('m') + get('s') / 60;
}

const list = (s: string | undefined, sep: RegExp) => (s ? s.split(sep).map((x) => x.trim().replace(/^"|"$/g, '')) : []);

export function parseGcode(text: string): Omit<SliceInfo, 'name'> | null {
  const find = (re: RegExp) => text.match(re)?.[1]?.trim();

  const cura = find(/^;TIME:(\d+(?:\.\d+)?)/m);
  const time =
    find(/total estimated time:\s*([^;\r\n]+)/i) ??
    find(/^; estimated printing time \(normal mode\)\s*=\s*(.+)$/m) ??
    find(/model printing time:\s*([^;\r\n]+)/i);
  const minutes = cura ? Number(cura) / 60 : time ? parseDuration(time) : 0;

  const gramsText = find(/^; filament used \[g\]\s*=\s*(.+)$/m) ?? find(/^; total filament weight \[g\]\s*[:=]\s*(.+)$/m) ?? find(/^; total filament used \[g\]\s*=\s*(.+)$/m);
  let grams = list(gramsText, /[,;]/).map((x) => Number(x) || 0);
  if (!grams.some((g) => g > 0)) {
    const meters = find(/^;Filament used:\s*([\d.]+)\s*m\b/m);
    grams = meters ? [metersToGrams(Number(meters))] : [];
  }
  const types = list(find(/^; filament_type\s*=\s*(.+)$/m), /;/);
  const colors = list(find(/^; filament_colou?r\s*=\s*(.+)$/m), /;/);

  const filaments = grams.map((g, i) => ({ grams: g, material: types[i] || null, color: colors[i] || null })).filter((f) => f.grams > 0);
  return minutes > 0 && filaments.length ? { minutes, plates: 1, filaments } : null;
}

export function parseSliceInfo(xml: string): Omit<SliceInfo, 'name'> | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const byKey = new Map<string, SliceFilament>();
  let seconds = 0;
  let plates = 0;
  for (const plate of Array.from(doc.querySelectorAll('plate'))) {
    const t = Number(plate.querySelector('metadata[key="prediction"]')?.getAttribute('value') ?? 0);
    const fils = Array.from(plate.querySelectorAll('filament'));
    if (!t || !fils.length) continue;
    plates++;
    seconds += t;
    for (const f of fils) {
      const material = f.getAttribute('type');
      const color = f.getAttribute('color');
      const key = `${f.getAttribute('id')}|${material}|${color}`;
      const cur = byKey.get(key) ?? { grams: 0, material, color };
      cur.grams += Number(f.getAttribute('used_g') ?? 0);
      byKey.set(key, cur);
    }
  }
  const filaments = [...byKey.values()].filter((f) => f.grams > 0);
  return seconds > 0 && filaments.length ? { minutes: seconds / 60, plates, filaments } : null;
}

/** Extrai um único arquivo de um .zip/.3mf sem biblioteca externa. */
async function unzipEntry(file: Blob, wanted: string): Promise<string | null> {
  const tailStart = Math.max(0, file.size - 65557);
  const tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const cdSize = tail.getUint32(eocd + 12, true);
  const cdStart = tail.getUint32(eocd + 16, true);
  const cd = new DataView(await file.slice(cdStart, cdStart + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  for (let p = 0; p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50; ) {
    const method = cd.getUint16(p + 10, true);
    const size = cd.getUint32(p + 20, true);
    const nameLen = cd.getUint16(p + 28, true);
    const skip = cd.getUint16(p + 30, true) + cd.getUint16(p + 32, true);
    const offset = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nameLen));
    if (name === wanted) {
      const head = new DataView(await file.slice(offset, offset + 30).arrayBuffer());
      const start = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const data = file.slice(start, start + size);
      if (method === 0) return data.text();
      return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    p += 46 + nameLen + skip;
  }
  return null;
}

export async function readSliceFile(file: File): Promise<SliceInfo> {
  const name = file.name.replace(/(\.gcode)?\.(3mf|gcode)$/i, '');
  if (/\.3mf$/i.test(file.name)) {
    const xml = await unzipEntry(file, 'Metadata/slice_info.config');
    const r = xml ? parseSliceInfo(xml) : null;
    if (!r) throw new Error(NOT_SLICED);
    return { name, ...r };
  }
  if (/\.gcode$/i.test(file.name)) {
    // os dados ficam no começo ou no fim: não precisa ler o arquivo inteiro (pode ter centenas de MB)
    const PART = 512 * 1024;
    const text = file.size <= PART * 2 ? await file.text() : (await file.slice(0, PART).text()) + '\n' + (await file.slice(-PART).text());
    const r = parseGcode(text);
    if (!r) throw new Error('Não achei o peso e o tempo nesse .gcode.');
    return { name, ...r };
  }
  throw new Error('Use um arquivo .gcode ou .3mf já fatiado.');
}

const rgb = (hex?: string | null) => {
  const h = hex?.replace('#', '').slice(0, 6);
  return h && /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) : null;
};
const family = (m?: string | null) => (m ?? '').toUpperCase().replace(/[^A-Z]/g, '');

/** Filamento cadastrado do mesmo material com a cor mais parecida (preferindo o que tem estoque). */
export function matchFilament(f: SliceFilament, filaments: Filament[], stockOf: (id: number) => number): Filament | null {
  const want = rgb(f.color);
  const mat = family(f.material);
  if (!want || !mat) return null;
  let best: { f: Filament; score: number } | null = null;
  for (const c of filaments) {
    const have = rgb(c.color_hex);
    if (!have || c.multi_color_hexes || !family(c.material).startsWith(mat)) continue;
    const dist = Math.hypot(...have.map((v, i) => v - want[i]));
    if (dist > 60) continue;
    const score = dist + (stockOf(c.id) >= f.grams ? 0 : 30);
    if (!best || score < best.score) best = { f: c, score };
  }
  return best?.f ?? null;
}
