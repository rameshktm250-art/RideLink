import type { LatLng } from '../geo';
import type { Place } from '../nav/types';
import { MAPS_KEY } from './loader';
import { engine } from './engine';
import { photonSearch, photonReverse, overpassNearby, nominatimSearch, parseLocationText } from './osm';
import { isGoogleMapsLink, resolveGoogleLink, nativeGet } from './googleLink';
import { Capacitor } from '@capacitor/core';
import { DEMO_PLACES } from './demoPlaces';

const BASE = 'https://places.googleapis.com/v1';
let session = crypto.randomUUID();
export const newPlacesSession = () => { session = crypto.randomUUID(); };

async function post(path: string, body: unknown, mask?: string) {
  const res = await fetch(`${BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': MAPS_KEY, ...(mask ? { 'X-Goog-FieldMask': mask } : {}) },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message ?? `Places error ${res.status}`);
  return json;
}

export interface Suggestion { placeId: string; main: string; secondary: string; demo?: Place; place?: Place }

export async function autocomplete(input: string, bias?: LatLng, region = 'lk'): Promise<Suggestion[]> {
  if (!input.trim()) return [];
  const pasted = parseLocationText(input);
  if (pasted) return [{ placeId: pasted.id, main: pasted.name, secondary: pasted.address, place: pasted }];
  if (isGoogleMapsLink(input)) {
    if (!Capacitor.isNativePlatform()) throw new Error('Google Maps share links open only in the Gen3 Connect app. Paste the coordinates instead.');
    // free geocoder as a last resort when Google's link carries only the name + address
    const geocode = async (q: string) => { const r = await photonSearch(q, bias, region).catch(() => [] as Suggestion[]); return r[0]?.place ?? (await nominatimSearch(q, bias, region).catch(() => [] as Suggestion[]))[0]?.place ?? null; };
    let p: Place | null = null, why = '';
    try { p = await resolveGoogleLink(input, nativeGet, geocode); } catch (e: any) { why = e?.message === 'offline' ? 'offline' : 'no-place'; console.warn('[google link]', e?.detail ?? e); }
    if (p) return [{ placeId: p.id, main: p.name, secondary: `From Google Maps · ${p.address}`, place: p }];
    throw new Error(why === 'offline'
      ? 'No internet right now, so the short link can\'t be opened. Try again when you have data, or paste the coordinates (long-press the spot in Google Maps).'
      : 'Google didn\'t return a location for that link. Try sharing the place again from Google Maps, or long-press the spot and copy the coordinates.');
  }
  if (engine() === 'osm') {
    // Photon first; if it finds little, ask Nominatim too (different matching), merged and de-duplicated
    const a = await photonSearch(input, bias, region).catch(() => [] as Suggestion[]);
    if (a.length >= 3) return a;
    const b = await nominatimSearch(input, bias, region).catch(() => [] as Suggestion[]);
    const seen = new Set(a.map((x) => x.main.toLowerCase()));
    return [...a, ...b.filter((x) => !seen.has(x.main.toLowerCase()))];
  }
  if (engine() === 'demo') {
    const q = input.toLowerCase();
    return DEMO_PLACES.filter((p) => (p.name + p.address).toLowerCase().includes(q))
      .map((p) => ({ placeId: p.id, main: p.name, secondary: p.address, demo: p }));
  }
  const body: any = { input, sessionToken: session, includedRegionCodes: region ? [region] : undefined };
  if (bias) body.locationBias = { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 50000 } };
  const json = await post('places:autocomplete', body);
  return (json.suggestions ?? [])
    .filter((s: any) => s.placePrediction)
    .map((s: any) => ({
      placeId: s.placePrediction.placeId,
      main: s.placePrediction.structuredFormat?.mainText?.text ?? s.placePrediction.text?.text ?? '',
      secondary: s.placePrediction.structuredFormat?.secondaryText?.text ?? '',
    }));
}

export async function placeDetails(s: Suggestion): Promise<Place> {
  if (s.demo) return s.demo;
  if (s.place) return s.place;
  const res = await fetch(`${BASE}/places/${encodeURIComponent(s.placeId)}?sessionToken=${session}`, {
    headers: { 'X-Goog-Api-Key': MAPS_KEY, 'X-Goog-FieldMask': 'id,displayName,formattedAddress,location' },
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message ?? 'Place lookup failed');
  newPlacesSession(); // a selected place ends the billing session
  return { id: j.id, name: j.displayName?.text ?? s.main, address: j.formattedAddress ?? s.secondary, location: { lat: j.location.latitude, lng: j.location.longitude } };
}

export type NearbyKind = 'fuel' | 'workshop' | 'hospital' | 'police' | 'food' | 'atm';

const MASK = 'places.id,places.displayName,places.formattedAddress,places.location';
const toPlace = (p: any): Place => ({
  id: p.id, name: p.displayName?.text ?? 'Place', address: p.formattedAddress ?? '',
  location: { lat: p.location.latitude, lng: p.location.longitude },
});

export async function nearby(kind: NearbyKind, at: LatLng, radiusM = 8000): Promise<Place[]> {
  if (engine() === 'demo') return DEMO_PLACES.filter((p) => p.id.startsWith(`demo-${kind}`));
  if (engine() === 'osm') return overpassNearby(kind, at, Math.min(radiusM, 6000));
  const circle = { center: { latitude: at.lat, longitude: at.lng }, radius: radiusM };
  if (kind === 'workshop') {
    // There is no motorcycle-repair place type, so use a text query instead.
    const j = await post('places:searchText', { textQuery: 'motorcycle repair workshop', locationBias: { circle }, maxResultCount: 15 }, MASK);
    return (j.places ?? []).map(toPlace);
  }
  const types = { fuel: ['gas_station'], hospital: ['hospital'], police: ['police'], food: ['restaurant'], atm: ['atm'] }[kind];
  const j = await post('places:searchNearby', { includedTypes: types, maxResultCount: 15, rankPreference: 'DISTANCE', locationRestriction: { circle } }, MASK);
  return (j.places ?? []).map(toPlace);
}

/** Reverse-geocode a dropped pin. Needs the Geocoding API; falls back to coordinates. */
export async function reverseGeocode(p: LatLng): Promise<Place> {
  const fallback: Place = { id: `pin-${p.lat.toFixed(5)}-${p.lng.toFixed(5)}`, name: 'Dropped pin', address: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`, location: p };
  if (engine() === 'demo') return fallback;
  if (engine() === 'osm') { try { return (await photonReverse(p)) ?? fallback; } catch { return fallback; } }
  try {
    const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${p.lat},${p.lng}&key=${MAPS_KEY}`);
    const j = await r.json();
    const top = j.results?.[0];
    if (!top) return fallback;
    return { ...fallback, name: top.address_components?.[0]?.long_name ?? 'Dropped pin', address: top.formatted_address };
  } catch { return fallback; }
}

/** Google Maps URLs API: opens the real Google Maps app straight into turn-by-turn. */
export function googleMapsNavUrl(to: LatLng, via: LatLng[] = [], twoWheeler = true): string {
  const q = new URLSearchParams({ api: '1', destination: `${to.lat},${to.lng}`, travelmode: twoWheeler ? 'two-wheeler' : 'driving', dir_action: 'navigate' });
  // origin is omitted on purpose: Google starts navigation only when the origin is the user's current location.
  // Mobile Maps accepts at most 3 waypoints.
  if (via.length) q.set('waypoints', via.slice(0, 3).map((v) => `${v.lat},${v.lng}`).join('|'));
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

/** Walking directions back to a parked bike, in the Google Maps app. */
export const walkToUrl = (to: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}&travelmode=walking`;

