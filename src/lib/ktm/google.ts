import { create } from 'zustand';
import { hasMapsKey, loadGoogleMaps } from '../maps/loader';
import { haversine, type LatLng } from '../geo';
import type { KtmDealer, KtmRecommended } from './data';

/**
 * KTM showrooms, service and parts shops from Google (name, phone, rating, hours, photo, district),
 * using the rider's own Google Maps key (Places API). Kept for a day so the app doesn't spend quota.
 */
type State = { shops: KtmDealer[]; status: 'idle' | 'loading' | 'ok' | 'nokey' | 'error'; error?: string; at: number };
const KEY = 'rl.ktmGoogle';
const load = (): State => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.shops) return { ...s, status: 'ok' }; } catch { /* */ } return { shops: [], status: 'idle', at: 0 }; };
export const useKtmShops = create<State>(() => load());

const QUERIES = ['KTM motorcycle showroom', 'KTM motorcycle service', 'KTM bike service centre', 'KTM spare parts'];
const FIELDS = ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'userRatingCount', 'nationalPhoneNumber', 'regularOpeningHours', 'photos', 'addressComponents', 'googleMapsURI', 'businessStatus'];

function toDealer(p: any, rec?: KtmRecommended): KtmDealer | null {
  const loc = p.location; if (!loc) return null;
  const comp = (t: string) => p.addressComponents?.find((c: any) => c.types?.includes(t))?.longText as string | undefined;
  const name: string = p.displayName ?? '';
  const n = name.toLowerCase();
  const tags = [/(showroom|sales|ktm\s*(lanka|peliyagoda|battaramulla))/.test(n) ? 'Sales' : '', /(service|garage|repair|motor|bike house|works)/.test(n) ? 'Service' : '', /(parts|spare)/.test(n) ? 'Parts' : ''].filter(Boolean);
  let photo: string | undefined;
  try { photo = p.photos?.[0]?.getURI?.({ maxWidth: 800 }); } catch { /* */ }
  return {
    id: `g-${p.id}`, name, address: p.formattedAddress ?? '', phone: (p.nationalPhoneNumber ?? '').replace(/\s/g, ''), tags: tags.length ? tags : ['Service'],
    lat: typeof loc.lat === 'function' ? loc.lat() : loc.lat, lng: typeof loc.lng === 'function' ? loc.lng() : loc.lng,
    district: (comp('administrative_area_level_2') ?? '').replace(/ District$/, '') || undefined, province: (comp('administrative_area_level_1') ?? '').replace(/ Province$/, '') || undefined,
    rating: p.rating ?? undefined, reviews: p.userRatingCount ?? undefined, hours: p.regularOpeningHours?.weekdayDescriptions, photo,
    recommended: !!rec, note: rec?.note, source: 'google', mapsUrl: p.googleMapsURI,
  };
}

export async function refreshGoogleShops(center: LatLng | null, recommended: KtmRecommended[] = [], force = false) {
  const st = useKtmShops.getState();
  if (!hasMapsKey) { useKtmShops.setState({ status: st.shops.length ? 'ok' : 'nokey' }); return; }
  if (!force && st.shops.length && Date.now() - st.at < 864e5) return;
  if (st.status === 'loading') return;
  useKtmShops.setState({ status: 'loading' });
  try {
    await loadGoogleMaps();
    const { Place } = (await (window as any).google.maps.importLibrary('places')) as any;
    const bias = center ?? { lat: 7.5, lng: 80.7 };
    const run = async (textQuery: string, rec?: KtmRecommended) => {
      const { places } = await Place.searchByText({ textQuery, fields: FIELDS, locationBias: { center: bias, radius: 50000 }, region: 'lk', maxResultCount: rec ? 3 : 15 });
      return (places as any[]).filter((p) => p.businessStatus !== 'CLOSED_PERMANENTLY').map((p) => toDealer(p, rec)).filter(Boolean) as KtmDealer[];
    };
    const found = new Map<string, KtmDealer>();
    for (const r of recommended) for (const d of (await run(r.query, r)).slice(0, 1)) found.set(d.id, d);
    for (const q of QUERIES) for (const d of await run(`${q} Sri Lanka`)) if (!found.has(d.id) && /ktm|motor|bike|cycle/i.test(d.name)) found.set(d.id, d);
    // open-now is asked per shop (Google charges per call, so only for the first few)
    const list = [...found.values()];
    const shops = { shops: list, status: 'ok' as const, at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(shops)); } catch { /* full */ }
    useKtmShops.setState(shops);
  } catch (e: any) {
    useKtmShops.setState({ status: st.shops.length ? 'ok' : 'error', error: String(e?.message ?? e) });
  }
}

/** DPMC's list + Google's shops in one list: same shop (within 150 m or same name) is merged, Google details win. */
export function mergeShops(dpmc: KtmDealer[], google: KtmDealer[]): KtmDealer[] {
  const out: KtmDealer[] = dpmc.map((d) => ({ ...d, source: 'dpmc' as const }));
  for (const g of google) {
    const twin = out.find((d) => haversine(d, g) < 150 || d.name.toLowerCase() === g.name.toLowerCase());
    if (twin) Object.assign(twin, { rating: g.rating, reviews: g.reviews, hours: g.hours, photo: g.photo, phone: twin.phone || g.phone, mapsUrl: g.mapsUrl, recommended: twin.recommended || g.recommended });
    else out.push(g);
  }
  return out;
}

/** Ranking: recommended first, then stars weighted by how many people rated (4.8 from 3 reviews < 4.6 from 200). */
export const score = (d: KtmDealer) => (d.recommended ? 100 : 0) + (d.rating ? d.rating * Math.min(1, Math.log10(1 + (d.reviews ?? 0)) / 2) : 0);
