import { useSettings } from '../../state/settings';
import * as maplibregl from 'maplibre-gl';
import { getCached, putCached, isTileUrl, offlineMaxZoom } from './offline';
import { reportNet, reportOfflineHit, useConnectivity, rideTileBudget } from '../native/connectivity';
// MapLibre 6 looks for its worker next to its own file; once bundled that file is gone ("Worker failed to load"),
// which left the map black on iPhone. Bundle the worker explicitly and tell MapLibre where it is.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
maplibregl.setWorkerUrl(workerUrl);
// iPhone memory: each map worker is a separate JS heap; two are plenty for one map
try { maplibregl.setWorkerCount(2); maplibregl.setMaxParallelImageRequests(8); } catch { /* older API */ }

/**
 * iPhone fix: inside the app's WKWebView, MapLibre's background workers could not download OpenFreeMap tiles,
 * leaving a black map even though the style loaded. Every OpenFreeMap URL is rewritten to `ofm://…`, and this
 * handler fetches it on the main thread (the path that is known to work), then hands the bytes to MapLibre.
 */
export const OFM = 'https://tiles.openfreemap.org';
export const diag = { tilesOk: 0, tileErrors: 0, offlineHits: 0, lastError: '', styleOk: false };
(globalThis as any).__rlMapDiag = diag; // visible in Safari Web Inspector for troubleshooting

const toOfm = (s: string) => s.split(OFM).join('ofm://tiles.openfreemap.org');
const toHttps = (u: string) => u.replace(/^ofm:\/\//, 'https://');

let installed = false;
export function installOfmProtocol() {
  if (installed) return;
  installed = true;
  maplibregl.addProtocol('ofm', async (params, abort) => {
    const url = toHttps(params.url);
    const tile = isTileUrl(url);
    const decode = (buf: ArrayBuffer) => (params.type === 'json' ? { data: JSON.parse(toOfm(new TextDecoder().decode(buf))) } : { data: buf });
    // tiles: saved offline copy first (works with no data); everything else: network first, saved copy as fallback
    // rider can switch offline maps off (Offline maps → Use offline maps): then the map always loads online
    const offlineOn = useSettings.getState().useOffline !== false;
    if (tile && offlineOn) { const c = await getCached(url); if (c) { diag.tilesOk++; diag.offlineHits++; if (!useConnectivity.getState().online) reportOfflineHit(); return decode(c); } }
    const t0 = performance.now();
    try {
      const res = await fetch(url, { signal: abort.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.replace(OFM, '')}`);
      const buf = await res.arrayBuffer();
      reportNet(true, performance.now() - t0);
      if (tile) { diag.tilesOk++; if (offlineOn && rideTileBudget.left > 0) { rideTileBudget.left--; void putCached(url, buf.slice(0)); } } else void putCached(url, buf.slice(0));
      return decode(buf);
    } catch (e: any) {
      if (e?.name !== 'AbortError') reportNet(false, performance.now() - t0);
      if (!tile && offlineOn) {
        const c = await getCached(url);
        if (c) {
          reportOfflineHit();
          const out: any = decode(c);
          // offline TileJSON: stop at the saved country zoom so deeper zooms reuse (over-zoom) saved tiles
          const cap = /\/planet$/.test(url) ? await offlineMaxZoom() : null;
          if (cap != null && out.data && typeof out.data === 'object') out.data.maxzoom = Math.min(out.data.maxzoom ?? 14, cap);
          return out;
        }
      }
      if (e?.name !== 'AbortError') { diag.tileErrors++; diag.lastError = String(e?.message ?? e); }
      throw e;
    }
  });
}

/** Fetch a style JSON on the main thread and point all its resources at the ofm:// handler. */
export async function loadOfmStyle(url: string): Promise<any> {
  let text: string;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Map style HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    void putCached(url, buf.slice(0));
    text = new TextDecoder().decode(buf);
  } catch (e) {
    const c = await getCached(url); // offline: the copy saved with an offline map
    if (!c) throw e;
    text = new TextDecoder().decode(c);
  }
  const style = JSON.parse(toOfm(text));
  diag.styleOk = true;
  return style;
}

// ───── renderer choice (persisted so a phone that can't draw vector maps goes straight to the simple map) ─────
export type Renderer = 'vector' | 'simple';
export const getRenderer = (): Renderer => { try { return (localStorage.getItem('rl.mapRenderer') as Renderer) || 'vector'; } catch { return 'vector'; } };
export const setRenderer = (r: Renderer) => { try { localStorage.setItem('rl.mapRenderer', r); } catch { /* ignore */ } };
