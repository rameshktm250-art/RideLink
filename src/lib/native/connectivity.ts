/**
 * What the phone can use right now, kept up to date:
 *  - Internet path from iOS NWPathMonitor (via @capacitor/network): Wi-Fi, mobile data or none. iOS decides which
 *    radio carries data (normally Wi-Fi when joined, mobile data otherwise) — apps cannot switch radios on or off,
 *    and iOS does not tell apps the signal bars, so "weak" is measured from our own requests (slow / failing).
 *  - GPS from Core Location fixes (works with no internet at all).
 *  - Offline map packs saved on the phone, and whether the map is currently drawing from them.
 */
import { create } from 'zustand';
import { isNative } from './platform';
import { listPacks, bboxAround, SRI_LANKA_BBOX, type Pack } from '../maps/offline';

export type Link = 'wifi' | 'cellular' | 'none' | 'unknown';
export type Level = 'active' | 'weak' | 'standby' | 'off';

interface Conn {
  link: Link;           // the path iOS is using for data
  online: boolean;      // iOS says there is a usable path
  /** recent request results (ms, ok) for quality */
  samples: { t: number; ok: boolean; ms: number }[];
  packs: Pack[];
  offlineHitAt: number; // last time a map tile came from the phone instead of the internet
  set(p: Partial<Conn>): void;
}

export const useConnectivity = create<Conn>((set) => ({
  link: 'unknown', online: typeof navigator === 'undefined' ? true : navigator.onLine !== false, samples: [], packs: [], offlineHitAt: 0,
  set: (p) => set(p),
}));

/** Record how a network request went (tiles, routing, search); feeds the "weak" detection. */
export function reportNet(ok: boolean, ms: number) {
  const s = useConnectivity.getState();
  const now = Date.now();
  const samples = [...s.samples.filter((x) => now - x.t < 60_000), { t: now, ok, ms }].slice(-30);
  // a request got through: we are online whatever the last path event said
  useConnectivity.setState(ok ? { samples, online: true } : { samples });
}
/** While navigating, tiles you see are also saved, so a dead zone a bit later still has a map (capped per ride). */
export const rideTileBudget = { left: 0 };
export const setRideTileCache = (on: boolean) => { rideTileBudget.left = on ? 1500 : 0; };
export const reportOfflineHit = () => useConnectivity.setState({ offlineHitAt: Date.now() });

/** good / weak / down from the last minute of real requests */
export function netQuality(c: Pick<Conn, 'online' | 'samples'> = useConnectivity.getState(), now = Date.now()): 'good' | 'weak' | 'down' | 'idle' {
  if (!c.online) return 'down';
  const recent = c.samples.filter((x) => now - x.t < 45_000);
  if (!recent.length) return 'idle';
  const fails = recent.filter((x) => !x.ok).length;
  if (fails === recent.length && recent.length >= 2) return 'down';
  const okMs = recent.filter((x) => x.ok).map((x) => x.ms).sort((a, b) => a - b);
  const median = okMs[Math.floor(okMs.length / 2)] ?? 0;
  return fails / recent.length > 0.34 || median > 2500 ? 'weak' : 'good';
}

/** State of each icon in the status strip. */
export function linkLevel(which: 'wifi' | 'cellular', c = useConnectivity.getState(), now = Date.now()): Level {
  if (c.link === 'unknown') return 'standby';
  if (c.link !== which) return c.link === 'none' ? 'off' : 'standby'; // not the path iOS is using right now
  const q = netQuality(c, now);
  return q === 'down' ? 'off' : q === 'weak' ? 'weak' : 'active';
}

export function packCovers(p: Pack, at: { lat: number; lng: number }): boolean {
  if (!p.complete) return false;
  const b = p.kind === 'country' ? SRI_LANKA_BBOX : bboxAround(p.center, p.radiusKm);
  return at.lat >= b.s && at.lat <= b.n && at.lng >= b.w && at.lng <= b.e;
}
export function offlineLevel(at: { lat: number; lng: number } | null, c = useConnectivity.getState(), now = Date.now()): Level {
  const covered = at ? c.packs.some((p) => packCovers(p, at)) : c.packs.some((p) => p.complete);
  if (!covered) return 'off';
  return now - c.offlineHitAt < 20_000 ? 'active' : 'standby'; // drawing from saved tiles right now vs. ready as backup
}

export type GpsLevel = 'active' | 'weak' | 'searching' | 'denied';
/** GPS is "active" only with a real, fresh, accurate fix. */
export function gpsLevel(n: { position: unknown; accuracy: number | null; gpsError: string | null; lastFixAt?: number }, now = Date.now()): GpsLevel {
  if (n.gpsError && /permission|denied|not authori/i.test(n.gpsError)) return 'denied';
  if (!n.position || !n.lastFixAt) return 'searching';
  const age = now - n.lastFixAt;
  if (age > 20_000) return 'searching';
  if ((n.accuracy ?? 999) > 30 || age > 6000) return 'weak';
  return 'active';
}

let started = false;
export async function startConnectivity(onChange?: (online: boolean) => void) {
  if (started) return; started = true;
  const apply = (connected: boolean, type: string) => {
    const was = useConnectivity.getState().online;
    const link: Link = !connected ? 'none' : type === 'wifi' ? 'wifi' : type === 'cellular' ? 'cellular' : 'unknown';
    useConnectivity.setState({ online: connected, link });
    if (was !== connected) onChange?.(connected);
  };
  try {
    const { Network } = await import('@capacitor/network');
    const s = await Network.getStatus();
    apply(s.connected, s.connectionType);
    await Network.addListener('networkStatusChange', (st) => apply(st.connected, st.connectionType));
  } catch {
    // browser: best effort
    const nav: any = navigator;
    const type = () => (nav.connection?.type === 'wifi' ? 'wifi' : nav.connection?.type === 'cellular' ? 'cellular' : isNative ? 'unknown' : 'unknown');
    apply(navigator.onLine !== false, type());
    window.addEventListener('online', () => apply(true, type()));
    window.addEventListener('offline', () => apply(false, 'none'));
  }
  const refreshPacks = () => listPacks().then((packs) => useConnectivity.setState({ packs })).catch(() => {});
  refreshPacks();
  window.addEventListener('rl:packs-changed', refreshPacks);
  setInterval(refreshPacks, 60_000);
}
