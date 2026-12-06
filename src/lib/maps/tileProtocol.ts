import * as maplibregl from 'maplibre-gl';
// MapLibre 6 looks for its worker next to its own file; once bundled that file is gone ("Worker failed to load"),
// which left the map black on iPhone. Bundle the worker explicitly and tell MapLibre where it is.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
maplibregl.setWorkerUrl(workerUrl);

/**
 * iPhone fix: inside the app's WKWebView, MapLibre's background workers could not download OpenFreeMap tiles,
 * leaving a black map even though the style loaded. Every OpenFreeMap URL is rewritten to `ofm://…`, and this
 * handler fetches it on the main thread (the path that is known to work), then hands the bytes to MapLibre.
 */
export const OFM = 'https://tiles.openfreemap.org';
export const diag = { tilesOk: 0, tileErrors: 0, lastError: '', styleOk: false };
(globalThis as any).__rlMapDiag = diag; // visible in Safari Web Inspector for troubleshooting

const toOfm = (s: string) => s.split(OFM).join('ofm://tiles.openfreemap.org');
const toHttps = (u: string) => u.replace(/^ofm:\/\//, 'https://');

let installed = false;
export function installOfmProtocol() {
  if (installed) return;
  installed = true;
  maplibregl.addProtocol('ofm', async (params, abort) => {
    const url = toHttps(params.url);
    try {
      const res = await fetch(url, { signal: abort.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.replace(OFM, '')}`);
      if (params.type === 'json') return { data: JSON.parse(toOfm(await res.text())) };
      const data = await res.arrayBuffer();
      if (/\.pbf|\.mvt|\/\d+\/\d+\/\d+/.test(url)) diag.tilesOk++;
      return { data };
    } catch (e: any) {
      if (e?.name !== 'AbortError') { diag.tileErrors++; diag.lastError = String(e?.message ?? e); }
      throw e;
    }
  });
}

/** Fetch a style JSON on the main thread and point all its resources at the ofm:// handler. */
export async function loadOfmStyle(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Map style HTTP ${res.status}`);
  const style = JSON.parse(toOfm(await res.text()));
  diag.styleOk = true;
  return style;
}

// ───── renderer choice (persisted so a phone that can't draw vector maps goes straight to the simple map) ─────
export type Renderer = 'vector' | 'simple';
export const getRenderer = (): Renderer => { try { return (localStorage.getItem('rl.mapRenderer') as Renderer) || 'vector'; } catch { return 'vector'; } };
export const setRenderer = (r: Renderer) => { try { localStorage.setItem('rl.mapRenderer', r); } catch { /* ignore */ } };
