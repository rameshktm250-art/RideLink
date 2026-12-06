import { SVC_MAIN } from './bccu/protocol';

/** A device seen while scanning. */
export interface Seen { id: string; name?: string | null; uuids?: string[]; rssi?: number; connected?: boolean }
export interface KnownBike { id: string; name: string }

// KTM group dashboards (KTM, Husqvarna, GASGAS) share the same "BCCU" Bluetooth unit
const NAME = /\b(ktm|bccu|duke|rc ?\d{3}|adventure|smc|husq|svartpilen|vitpilen|gas ?gas)/i;

/** Why a device counts as a KTM dashboard, or null if it doesn't. */
export function ktmReason(d: Seen, known: KnownBike[] = []): 'known' | 'service' | 'name' | null {
  if (known.some((k) => k.id === d.id || (!!d.name && k.name === d.name))) return 'known';
  if ((d.uuids ?? []).some((u) => u.toLowerCase() === SVC_MAIN)) return 'service';
  if (d.name && NAME.test(d.name)) return 'name';
  return null;
}

/** Best KTM dashboard among scan results: your own bike first, then the strongest signal. */
export function pickKtm(seen: Seen[], known: KnownBike[] = []): Seen | null {
  const rank = { known: 0, service: 1, name: 2 } as const;
  const c = seen.map((d) => ({ d, r: ktmReason(d, known) })).filter((x) => x.r) as { d: Seen; r: keyof typeof rank }[];
  c.sort((a, b) => rank[a.r] - rank[b.r] || Number(!!b.d.connected) - Number(!!a.d.connected) || (b.d.rssi ?? -200) - (a.d.rssi ?? -200));
  return c[0]?.d ?? null;
}

const KEY = 'rl.knownBikes';
export const knownBikes = (): KnownBike[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };
export function rememberBike(b: KnownBike) {
  try { localStorage.setItem(KEY, JSON.stringify([b, ...knownBikes().filter((k) => k.id !== b.id)].slice(0, 5))); } catch { /* */ }
}
