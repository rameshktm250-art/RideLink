/**
 * Offline routes: the Sri Lanka road network (built by GitHub from OpenStreetMap), stored on the phone,
 * and a background worker that works out routes from it when there is no data connection.
 */
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import type { LatLng } from '../geo';
import { cumulativeDistances } from '../geo';
import type { Route } from '../nav/types';
import { bikeIssue } from '../maps/bikeRules';
import type { OfflineRoute } from './roadGraph';

export const ROADS_URL = 'https://github.com/rameshktm250-art/RideLink/releases/download/offline-roads/lk-roads.bin.gz';
export const ROADS_META = 'https://github.com/rameshktm250-art/RideLink/releases/download/offline-roads/lk-roads.json';
const FILE = 'offline/lk-roads.bin.gz';
const KEY = 'rl.roads'; // { bytes, at, version }
const native = () => Capacitor.isNativePlatform();

export interface RoadsInfo { bytes: number; at: number; version?: string }
export const roadsInfo = (): RoadsInfo | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };

/** size of the download, from the release's metadata (falls back to a typical size) */
export async function roadsSize(): Promise<number> {
  try {
    if (native()) {
      const { CapacitorHttp } = await import('@capacitor/core');
      const r = await CapacitorHttp.get({ url: ROADS_META });
      const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      if (j?.bytes) return j.bytes;
    }
  } catch { /* offline */ }
  return 38 * 1024 * 1024;
}

export async function downloadRoads(onProgress: (done: number, total: number) => void): Promise<RoadsInfo> {
  let info: RoadsInfo;
  if (native()) {
    const h = await Filesystem.addListener('progress', (p) => { if (p.url === ROADS_URL) onProgress(p.bytes, p.contentLength); });
    try {
      await Filesystem.downloadFile({ url: ROADS_URL, path: FILE, directory: Directory.Data, progress: true, recursive: true });
    } finally { void h.remove(); }
    const st = await Filesystem.stat({ path: FILE, directory: Directory.Data });
    if (Number(st.size) < 1_000_000) { await Filesystem.deleteFile({ path: FILE, directory: Directory.Data }).catch(() => {}); throw new Error('the download was cut off. Try again'); }
    info = { bytes: Number(st.size), at: Date.now() };
  } else {
    // browser preview: keep it in the Cache API
    const res = await fetch(ROADS_URL);
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const blob = await res.blob();
    if (blob.size < 1_000_000) throw new Error('the download was cut off. Try again');
    await (await caches.open('rl-roads')).put(FILE, new Response(blob));
    info = { bytes: blob.size, at: Date.now() };
  }
  localStorage.setItem(KEY, JSON.stringify(info));
  unload();
  return info;
}

export async function deleteRoads() {
  unload();
  localStorage.removeItem(KEY);
  try { if (native()) await Filesystem.deleteFile({ path: FILE, directory: Directory.Data }); else await (await caches.open('rl-roads')).delete(FILE); } catch { /* gone */ }
}

/** the downloaded (gzipped) road file, read on the main thread and handed to the worker */
async function readFile(): Promise<ArrayBuffer> {
  if (native()) {
    const { uri } = await Filesystem.getUri({ path: FILE, directory: Directory.Data });
    const r = await fetch(Capacitor.convertFileSrc(uri)); // served by the app itself: works with no signal
    if (!r.ok) throw new Error('Offline roads file is missing. Download it again in Offline maps.');
    return r.arrayBuffer();
  }
  const hit = await (await caches.open('rl-roads')).match(FILE);
  if (!hit) throw new Error('Offline roads are not downloaded');
  return hit.arrayBuffer();
}

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, (d: any) => void>();
function call(msg: any): Promise<any> {
  if (!worker) {
    worker = new Worker(new URL('./router.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
    worker.onerror = (e) => { for (const f of waiting.values()) f({ ok: false, error: e.message || 'Offline router failed to start' }); waiting.clear(); };
  }
  const id = ++seq;
  return new Promise((res, rej) => { waiting.set(id, (d) => (d.ok ? res(d) : d.need ? res(d) : rej(new Error(d.error)))); worker!.postMessage({ ...msg, id }, msg.file ? [msg.file] : []); });
}
/** free the road network's memory (e.g. data came back) */
export function unload() { if (worker) { worker.terminate(); worker = null; waiting.clear(); } }

/** Works out a route on the phone. Throws if the roads are not downloaded or no road connects the points. */
export async function offlineRoute(pts: LatLng[]): Promise<Route> {
  if (!roadsInfo()) throw new Error('No connection to the map server, and offline routes are not downloaded (Offline maps → Download).');
  let d = await call({ type: 'route', pts });
  if (d.need) { await call({ type: 'load', file: await readFile(), gz: true }); d = await call({ type: 'route', pts }); }
  const r = d.route as OfflineRoute | null;
  if (!r || r.path.length < 2) throw new Error('No road connects these places in the offline map.');
  return toRoute(r);
}

export function toRoute(r: OfflineRoute): Route {
  const base: Route = {
    id: `offline-${Date.now()}`, summary: 'Offline route', distanceM: r.distanceM, durationS: Math.round(r.durationS),
    path: r.path, steps: r.steps, cum: cumulativeDistances(r.path), travelMode: 'OSM_MOTORCYCLE', warnings: [], roads: r.roads.slice(0, 4), offline: true,
  };
  return { ...base, bikeIssue: bikeIssue(base) };
}
