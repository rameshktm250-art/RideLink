/**
 * The offline map download runs here, outside the Offline maps screen, so it keeps going while you use the
 * rest of the app. The screen and a small progress pill (on every other screen) both read this.
 */
import { create } from 'zustand';
import { downloadPack, type BBox, type Progress } from './offline';
import { getRenderer, setRenderer } from './tileProtocol';

interface Job {
  name: string; prog: Progress | null; startedAt: number; msg: string; ok: boolean; running: boolean;
  start(o: { name: string; country: boolean; maxZoom: number; bbox?: BBox }): Promise<void>;
  stop(): void;
  clearMsg(): void;
}
let abort: AbortController | null = null;

export const useOfflineJob = create<Job>((set, get) => ({
  name: '', prog: null, startedAt: 0, msg: '', ok: true, running: false,
  async start(o) {
    if (get().running) return;
    if (getRenderer() !== 'vector') setRenderer('vector'); // offline maps need the 3D map
    abort = new AbortController();
    set({ name: o.name, running: true, msg: '', startedAt: Date.now(), prog: { done: 0, total: 1, bytes: 0, failed: 0 } });
    try {
      const c = o.bbox ? { lat: (o.bbox.n + o.bbox.s) / 2, lng: (o.bbox.w + o.bbox.e) / 2 } : { lat: 7.87, lng: 80.77 };
      const p = await downloadPack({ name: o.name, center: c, radiusKm: 0, maxZoom: o.maxZoom, country: o.country, bbox: o.bbox }, (prog) => set({ prog }), abort.signal);
      set({ ok: true, msg: p.complete ? `Saved “${o.name}”. This map now works without mobile data.` : `Saved “${o.name}” with some gaps (weak signal). Download again to fill them in.` });
    } catch (e: any) {
      set({ ok: false, msg: e?.name === 'AbortError' ? 'Download stopped. Start again to carry on where it stopped.' : `Download failed: ${e?.message ?? e}. Check your connection and try again.` });
    } finally {
      abort = null;
      set({ running: false, prog: null });
    }
  },
  stop() { abort?.abort(); },
  clearMsg() { set({ msg: '' }); },
}));
