import { create } from 'zustand';
import bundled from './ktm-lk.json';

export type KtmBike = { id: string; name: string; cat: string; cc: number; ps: number; nm: number; dash: string; price: number; gen?: string; features: string[]; image: string; url: string };
export type KtmDealer = { id: string; name: string; address: string; phone: string; tags: string[]; lat: number; lng: number; district?: string; province?: string;
  /** from Google: */ rating?: number; reviews?: number; hours?: string[]; openNow?: boolean; photo?: string; recommended?: boolean; source?: 'dpmc' | 'google'; note?: string; mapsUrl?: string };
export type KtmRecommended = { name: string; query: string; note?: string };
export type KtmData = { updated: string; source: string; bikes: KtmBike[]; dealers: KtmDealer[]; recommended?: KtmRecommended[] };

/** A GitHub job checks DPMC's site every day and saves any new price, model or photo to this file. */
export const KTM_DATA_URL = 'https://raw.githubusercontent.com/rameshktm250-art/RideLink/main/src/lib/ktm/ktm-lk.json';
const KEY = 'rl.ktmData';

function cached(): KtmData | null {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d?.bikes?.length ? d : null; } catch { return null; }
}
const newer = (a: KtmData, b: KtmData | null) => (b && b.updated >= a.updated ? b : a);

export const useKtm = create<{ data: KtmData; loaded: boolean }>(() => ({ data: newer(bundled as KtmData, cached()), loaded: false }));

let started = false;
export async function refreshKtm() {
  if (started) return; started = true;
  try {
    const r = await fetch(`${KTM_DATA_URL}?t=${Math.floor(Date.now() / 3.6e6)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as KtmData;
    if (!d?.bikes?.length) throw new Error('empty');
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* full */ }
    useKtm.setState({ data: d, loaded: true }); // DPMC's latest always wins
  } catch { useKtm.setState({ loaded: true }); started = false; }
}

export const lkr = (n: number) => `LKR ${Math.round(n).toLocaleString('en-US')}`;
export function updatedLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  const days = Math.round((Date.now() - d.getTime()) / 864e5);
  if (days <= 0) return 'checked today';
  if (days === 1) return 'checked yesterday';
  return `checked ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}
