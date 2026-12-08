/// <reference lib="webworker" />
import { parseGraph, routeThrough, type Graph } from './roadGraph';

let g: Graph | null = null;
let loading: Promise<void> | null = null;

async function load(file: ArrayBuffer, gzip: boolean) {
  const body = new Response(file).body!;
  const buf = await new Response(gzip ? body.pipeThrough(new DecompressionStream('gzip')) : body).arrayBuffer();
  g = parseGraph(buf);
}

self.onmessage = async (ev: MessageEvent) => {
  const { id, type, file, pts, gz } = ev.data;
  try {
    if (type === 'unload') { g = null; loading = null; self.postMessage({ id, ok: true }); return; }
    if (!g && type === 'load') { loading = load(file, gz !== false).catch((e) => { loading = null; throw e; }); }
    if (!g && loading) await loading;
    if (!g) { self.postMessage({ id, ok: false, need: true }); return; }
    if (type === 'load') { self.postMessage({ id, ok: true, nV: g!.nV }); return; }
    const r = routeThrough(g!, pts);
    self.postMessage({ id, ok: true, route: r });
  } catch (e: any) {
    self.postMessage({ id, ok: false, error: String(e?.message ?? e) });
  }
};
