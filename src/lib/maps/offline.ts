/**
 * Offline maps: download OpenFreeMap vector tiles for an area into IndexedDB on this phone.
 * The ofm:// tile handler reads them first, so the 3D map works with no mobile data.
 * Only the map picture is offline: new routes and search still need data (a route planned while online keeps working).
 */
import type { LatLng } from '../geo';
import { destination } from '../geo';

const DB = 'rl-offline', TILES = 'tiles', PACKS = 'packs';
const OFM = 'https://tiles.openfreemap.org';

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(TILES); r.result.createObjectStore(PACKS, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
function req<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((res, rej) => { const q = fn(d.transaction(store, mode).objectStore(store)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }));
}

/** Tile URLs contain a data-version folder (planet/20251203_…/z/x/y.pbf); drop it so saved tiles keep matching after updates. */
export function cacheKey(url: string): string {
  try { url = decodeURI(url); } catch { /* keep as is */ }
  return url.replace(/^ofm:\/\//, 'https://').replace(/\/planet\/[^/]+\/(\d+\/\d+\/\d+\.pbf)/, '/planet/_/$1').split('?')[0];
}
export const isTileUrl = (url: string) => /\/\d+\/\d+\/\d+\.(pbf|mvt)/.test(url);

export async function getCached(url: string): Promise<ArrayBuffer | null> {
  try { return (await req<ArrayBuffer | undefined>(TILES, 'readonly', (s) => s.get(cacheKey(url)))) ?? null; } catch { return null; }
}
export async function putCached(url: string, data: ArrayBuffer) {
  try { await req(TILES, 'readwrite', (s) => s.put(data, cacheKey(url))); } catch { /* storage full or private mode */ }
}

// ───── tile maths ─────
export function lng2x(lng: number, z: number) { return Math.floor(((lng + 180) / 360) * 2 ** z); }
export function lat2y(lat: number, z: number) { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); }
export interface BBox { w: number; s: number; e: number; n: number }
export function bboxAround(c: LatLng, radiusKm: number): BBox {
  const n = destination(c, 0, radiusKm * 1000), s = destination(c, 180, radiusKm * 1000);
  const e = destination(c, 90, radiusKm * 1000), w = destination(c, 270, radiusKm * 1000);
  return { w: w.lng, s: s.lat, e: e.lng, n: n.lat };
}
export function* tilesIn(b: BBox, zMin: number, zMax: number): Generator<[number, number, number]> {
  for (let z = zMin; z <= zMax; z++) {
    const x0 = lng2x(b.w, z), x1 = lng2x(b.e, z), y0 = lat2y(b.n, z), y1 = lat2y(b.s, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) yield [z, x, y];
  }
}
// ───── Sri Lanka outline (coarse, clockwise from Point Pedro) used to skip open-sea tiles ─────
export const SRI_LANKA_BBOX: BBox = { w: 79.45, s: 5.85, e: 81.95, n: 9.9 };
const LK: [number, number][] = [
  [80.23, 9.83], [80.6, 9.6], [80.82, 9.27], [81.2, 8.75], [81.24, 8.57], [81.4, 8.15], [81.7, 7.72], [81.84, 6.84],
  [81.75, 6.5], [81.4, 6.25], [81.12, 6.12], [80.59, 5.92], [80.21, 6.03], [80.0, 6.4], [79.84, 6.93], [79.83, 7.2],
  [79.8, 7.75], [79.7, 8.2], [79.75, 8.6], [79.7, 9.05], [79.9, 9.1], [80.0, 9.66],
];
function pointInPoly(x: number, y: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToPoly(x: number, y: number, poly: [number, number][]) {
  if (pointInPoly(x, y, poly)) return 0;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}
const x2lng = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const y2lat = (y: number, z: number) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
/** Keep a tile if it is within ~15 km of the (coarse) coastline outline; far-out sea tiles are skipped. */
export function tileTouchesSriLanka(z: number, x: number, y: number) {
  if (z < 10) return true;
  const w = x2lng(x, z), e = x2lng(x + 1, z), n = y2lat(y, z), s = y2lat(y + 1, z);
  const halfDiag = Math.hypot(e - w, n - s) / 2;
  return distToPoly((w + e) / 2, (n + s) / 2, LK) <= 0.15 + halfDiag;
}
export const COUNTRY_LEVELS = [
  { maxZoom: 12, label: 'Main roads', hint: 'towns & main roads' },
  { maxZoom: 13, label: 'All roads', hint: 'every street name' },
  { maxZoom: 14, label: 'Full detail', hint: 'buildings & paths' },
] as const;
export function countryTiles(maxZoom: number) { let n = 0; for (const [z, x, y] of tilesIn(SRI_LANKA_BBOX, 6, maxZoom)) if (tileTouchesSriLanka(z, x, y)) n++; return n; }

export function countTiles(b: BBox, zMin: number, zMax: number) { let n = 0; for (const _ of tilesIn(b, zMin, zMax)) n++; return n; }
/** OpenFreeMap tiles average roughly 35 KB around Sri Lankan towns (rough planning figure only). */
// calibrated on a real phone: all of Sri Lanka at full detail saved 146 MB
export const estimateMB = (tiles: number) => Math.max(1, Math.round((tiles * 7.4) / 1024));

// ───── packs ─────
export interface Pack { id: string; kind?: 'area' | 'country'; name: string; center: LatLng; radiusKm: number; maxZoom: number; tiles: number; bytes: number; createdAt: number; keys: string[]; complete: boolean }
export const listPacks = () => req<Pack[]>(PACKS, 'readonly', (s) => s.getAll() as IDBRequest<Pack[]>).catch(() => [] as Pack[]);
export const hasOfflinePacks = async () => (await listPacks()).some((p) => p.complete);

export async function deletePack(id: string) {
  setTimeout(() => window.dispatchEvent(new Event('rl:packs-changed')), 500);
  const packs = await listPacks();
  const me = packs.find((p) => p.id === id); if (!me) return;
  const keep = new Set(packs.filter((p) => p.id !== id).flatMap((p) => p.keys));
  for (const k of me.keys) if (!keep.has(k)) await req(TILES, 'readwrite', (s) => s.delete(k)).catch(() => {});
  await req(PACKS, 'readwrite', (s) => s.delete(id));
}

async function fetchBuf(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { signal });
      if (r.status === 404 || r.status === 204) return new ArrayBuffer(0); // empty sea tile
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.arrayBuffer();
    } catch (e) {
      if (signal.aborted || attempt >= 2) throw e;
      await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
    }
  }
}

/** The extra files a style needs offline: style JSON, TileJSON, sprites and Latin + Sinhala + Tamil glyphs. */
async function styleExtras(signal: AbortSignal): Promise<string[]> {
  const urls = [`${OFM}/styles/liberty`, `${OFM}/styles/dark`, `${OFM}/planet`];
  try {
    for (const styleUrl of [`${OFM}/styles/liberty`, `${OFM}/styles/dark`]) {
      const st = await (await fetch(styleUrl, { signal })).json();
      const sprite = typeof st.sprite === 'string' ? st.sprite : st.sprite?.[0]?.url;
      if (sprite) urls.push(`${sprite}.json`, `${sprite}.png`, `${sprite}@2x.json`, `${sprite}@2x.png`);
      const stacks = new Set<string>();
      for (const l of st.layers ?? []) { const f = l.layout?.['text-font']; if (Array.isArray(f) && f.every((x: unknown) => typeof x === 'string')) stacks.add(f.join(',')); }
      if (st.glyphs) for (const fs of stacks) for (const range of ['0-255', '256-511', '2816-3071', '3328-3583', '8192-8447']) urls.push(st.glyphs.replace('{fontstack}', encodeURIComponent(fs)).replace('{range}', range));
    }
  } catch { /* style extras are best-effort */ }
  return [...new Set(urls)];
}

export interface Progress { done: number; total: number; bytes: number; failed: number }

/**
 * Download every tile from zoom 6 to `maxZoom` (OpenFreeMap's data stops at 14, deeper zooms reuse z14)
 * within `radiusKm` of `center`. Resumable: tiles already saved are skipped.
 */
export async function downloadPack(opts: { name: string; center: LatLng; radiusKm: number; maxZoom?: number; country?: boolean; bbox?: BBox }, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<Pack> {
  const maxZoom = Math.min(14, opts.maxZoom ?? 14);
  const existing = opts.country ? (await listPacks()).find((p) => p.kind === 'country' && p.maxZoom === maxZoom) : undefined;
  if (navigator.storage?.persist) { try { await navigator.storage.persist(); } catch { /* not granted */ } }
  const tj = await (await fetch(`${OFM}/planet`, { signal })).json();
  const template: string = tj.tiles?.[0];
  if (!template) throw new Error('Could not read the map tile list');
  const bbox = opts.country ? SRI_LANKA_BBOX : opts.bbox ?? bboxAround(opts.center, opts.radiusKm);
  const tileUrls = [...tilesIn(bbox, 6, maxZoom)].filter(([z, x, y]) => !opts.country || tileTouchesSriLanka(z, x, y)).map(([z, x, y]) => template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  const extras = await styleExtras(signal);
  const all = [...extras, ...tileUrls];
  const pack: Pack = { id: existing?.id ?? `pack-${Date.now().toString(36)}`, kind: opts.country ? 'country' : 'area', name: opts.name, center: opts.center, radiusKm: opts.radiusKm, maxZoom, tiles: tileUrls.length, bytes: 0, createdAt: Date.now(), keys: all.map(cacheKey), complete: false };
  await req(PACKS, 'readwrite', (s) => s.put(pack));
  window.dispatchEvent(new Event('rl:packs-changed'));
  const prog: Progress = { done: 0, total: all.length, bytes: 0, failed: 0 };
  let i = 0;
  const worker = async () => {
    while (i < all.length && !signal.aborted) {
      const url = all[i++];
      try {
        const have = await getCached(url);
        if (have) { prog.bytes += have.byteLength; }
        else { const buf = await fetchBuf(url, signal); await putCached(url, buf); prog.bytes += buf.byteLength; }
      } catch { if (signal.aborted) return; prog.failed++; }
      prog.done++;
      if (prog.done % 10 === 0 || prog.done === prog.total) onProgress({ ...prog });
    }
  };
  await Promise.all(Array.from({ length: opts.country ? 8 : 6 }, worker));
  pack.bytes = prog.bytes;
  pack.complete = !signal.aborted && prog.failed < Math.max(3, all.length * 0.02);
  await req(PACKS, 'readwrite', (s) => s.put(pack));
  window.dispatchEvent(new Event('rl:packs-changed'));
  onProgress({ ...prog });
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  return pack;
}

/** Offline, cap the map's zoom at the deepest saved country level so MapLibre over-zooms saved tiles instead of asking for missing ones. */
export async function offlineMaxZoom(): Promise<number | null> {
  const c = (await listPacks()).filter((p) => p.kind === 'country' && p.complete);
  return c.length ? Math.max(...c.map((p) => p.maxZoom)) : null;
}
