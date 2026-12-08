/**
 * Free, key-less OpenStreetMap stack:
 *  - Routing: Valhalla (FOSSGIS public server, the engine behind openstreetmap.org directions), motorcycle costing.
 *  - Search / reverse geocoding: Photon (komoot).
 *  - Nearby fuel / workshops / food …: Overpass API.
 * All three are free community services with fair-use rules (one rider is fine). Map data © OpenStreetMap contributors.
 */
import type { LatLng } from '../geo';
import { cumulativeDistances, decodePolyline } from '../geo';
import type { Maneuver, Place, Route, RouteStep } from '../nav/types';
import { bikeIssue, mainRoads } from './bikeRules';

export const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
export const PHOTON = 'https://photon.komoot.io';
export const OVERPASS = 'https://overpass-api.de/api/interpreter';
/** Public Overpass servers, tried in order (the main one is often busy). */
export const OVERPASS_MIRRORS = [OVERPASS, 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const NOMINATIM = 'https://nominatim.openstreetmap.org';

/** Sri Lanka bounding box (minLon, minLat, maxLon, maxLat) to keep search results local. */
const BBOX: Record<string, string> = { lk: '79.4,5.8,82.0,9.95' };

async function getJson(url: string, init?: RequestInit, timeoutMs = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j?.error ?? j?.message ?? `Server error ${res.status}`);
    return j;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('The map server took too long. Check your mobile data and try again.');
    if (e instanceof TypeError) throw new Error('No connection to the map server. Check your mobile data.');
    throw e;
  } finally { clearTimeout(t); }
}

// ───────────────────────── routing ─────────────────────────

/** Valhalla maneuver type → our (Google-compatible) maneuver enum. Null = drop (destination markers). */
export function valhallaManeuver(t: number): Maneuver | null {
  switch (t) {
    case 1: case 2: case 3: return 'DEPART';
    case 4: case 5: case 6: return null;
    case 7: return 'NAME_CHANGE';
    case 8: case 17: case 22: return 'STRAIGHT';
    case 9: return 'TURN_SLIGHT_RIGHT';
    case 10: return 'TURN_RIGHT';
    case 11: return 'TURN_SHARP_RIGHT';
    case 12: return 'UTURN_RIGHT';
    case 13: return 'UTURN_LEFT';
    case 14: return 'TURN_SHARP_LEFT';
    case 15: return 'TURN_LEFT';
    case 16: return 'TURN_SLIGHT_LEFT';
    case 18: case 20: return 'RAMP_RIGHT';
    case 19: case 21: return 'RAMP_LEFT';
    case 23: return 'FORK_RIGHT';
    case 24: return 'FORK_LEFT';
    case 25: case 37: case 38: return 'MERGE';
    case 26: return 'ROUNDABOUT_LEFT'; // Sri Lanka drives on the left: roundabouts run clockwise
    case 27: return 'STRAIGHT';
    case 28: case 29: return 'FERRY';
    default: return 'STRAIGHT';
  }
}

export function parseValhallaTrip(trip: any, i: number): Route {
  const path: LatLng[] = [];
  const steps: RouteStep[] = [];
  for (const leg of trip.legs ?? []) {
    const pts = decodePolyline(leg.shape, 6);
    // consecutive legs share their joining point; leg-local shape index k ⇒ global index base + k
    const base = path.length ? path.length - 1 : 0;
    path.push(...(path.length ? pts.slice(1) : pts));
    for (const m of leg.maneuvers ?? []) {
      const man = valhallaManeuver(m.type);
      if (!man) continue;
      steps.push({
        maneuver: steps.length === 0 ? 'DEPART' : man,
        instruction: m.instruction ?? 'Continue',
        roadName: (m.street_names ?? m.begin_street_names ?? [])[0] ?? '',
        distanceM: 0, durationS: m.time ?? 0,
        startAlongM: base + (m.begin_shape_index ?? 0), // shape index for now, converted to metres below
        endAlongM: base + (m.end_shape_index ?? m.begin_shape_index ?? 0),
      });
    }
  }
  const cum = cumulativeDistances(path);
  const total = cum[cum.length - 1] || 0;
  // convert shape indices to metres along the path
  const at = (idx: number) => cum[Math.max(0, Math.min(cum.length - 1, Math.round(idx)))] ?? 0;
  for (const s of steps) { s.startAlongM = at(s.startAlongM); s.endAlongM = at(s.endAlongM); }
  for (let k = 0; k < steps.length; k++) {
    if (k < steps.length - 1) steps[k].endAlongM = steps[k + 1].startAlongM;
    steps[k].distanceM = Math.max(0, steps[k].endAlongM - steps[k].startAlongM);
  }
  if (steps.length) { steps[0].startAlongM = 0; steps[steps.length - 1].endAlongM = total; steps[steps.length - 1].distanceM = total - steps[steps.length - 1].startAlongM; }
  const base: Route = {
    id: `osm-${Date.now()}-${i}`,
    summary: i === 0 ? 'Recommended' : `Alternative ${i}`,
    distanceM: total,
    durationS: trip.summary?.time ?? 0,
    path, steps, cum, travelMode: 'OSM_MOTORCYCLE',
    warnings: [
      ...(trip.summary?.has_toll ? ['Includes a toll road'] : []),
      ...(trip.summary?.has_ferry ? ['Includes a ferry'] : []),
    ],
  };
  return { ...base, roads: mainRoads(base), bikeIssue: bikeIssue(base) };
}

/** Parses `{trip, alternates:[{trip}]}`. */
export function parseValhallaResponse(json: any): Route[] {
  const trips = [json?.trip, ...((json?.alternates ?? []).map((a: any) => a?.trip))].filter(Boolean);
  return trips.map((t, i) => parseValhallaTrip(t, i)).filter((r) => r.path.length > 1);
}

export interface OsmRouteReq {
  origin: LatLng; destination: LatLng; via?: LatLng[];
  avoidHighways?: boolean; avoidTolls?: boolean; avoidFerries?: boolean; alternatives?: boolean; shortest?: boolean;
}

export function valhallaBody(req: OsmRouteReq) {
  const pts = [req.origin, ...(req.via ?? []), req.destination];
  const body: any = {
    locations: pts.map((p, i) => ({ lat: p.lat, lon: p.lng, type: 'break' })),
    costing: 'motorcycle',
    costing_options: {
      motorcycle: {
        use_highways: req.avoidHighways ? 0 : 0.5,
        use_tolls: req.avoidTolls ? 0 : 0.5,
        use_ferry: req.avoidFerries ? 0 : 0.5,
        use_trails: 0,
        ...(req.shortest ? { shortest: true } : {}),
      },
    },
    directions_options: { units: 'kilometers', language: 'en-US' },
  };
  if (pts.length === 2 && req.alternatives !== false) body.alternates = 2;
  return body;
}

export async function valhallaRoutes(req: OsmRouteReq): Promise<Route[]> {
  // no data connection: work the route out on the phone from the offline road network
  const { roadsInfo, offlineRoute } = await import('../offline/roads');
  const pts = [req.origin, ...(req.via ?? []), req.destination];
  if (typeof navigator !== 'undefined' && navigator.onLine === false && roadsInfo()) return [await offlineRoute(pts)];
  let j: any;
  try {
    j = await getJson(VALHALLA, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(valhallaBody(req)) }, roadsInfo() ? 9000 : 15000);
  } catch (e: any) {
    if (roadsInfo() && /connection|too long/i.test(String(e?.message))) return [await offlineRoute(pts)];
    throw e;
  }
  return parseValhallaJson(j);
}

function parseValhallaJson(j: any): Route[] {
  if (j?.error_code) throw new Error(j.error ?? 'No route found');
  const routes = parseValhallaResponse(j);
  if (!routes.length) throw new Error('No route found');
  return routes;
}


// ───────────────────────── search ─────────────────────────

export interface OsmSuggestion { placeId: string; main: string; secondary: string; place: Place }

export function photonToPlace(f: any): Place {
  const p = f.properties ?? {};
  const [lng, lat] = f.geometry?.coordinates ?? [0, 0];
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street || p.city || p.district || 'Place';
  const addr = [p.name ? street : '', p.district, p.city ?? p.county, p.state].filter((x, i, a) => x && a.indexOf(x) === i && x !== name).join(', ');
  return { id: `osm-${p.osm_type ?? ''}${p.osm_id ?? `${lat},${lng}`}`, name, address: addr || p.country || '', location: { lat, lng } };
}

export async function photonSearch(q: string, bias?: LatLng, region = 'lk'): Promise<OsmSuggestion[]> {
  const u = new URLSearchParams({ q, limit: '8', lang: 'en' });
  if (bias) { u.set('lat', String(bias.lat)); u.set('lon', String(bias.lng)); }
  if (BBOX[region]) u.set('bbox', BBOX[region]);
  const j = await getJson(`${PHOTON}/api?${u}`, undefined, 10000);
  return (j.features ?? []).map((f: any) => { const place = photonToPlace(f); return { placeId: place.id, main: place.name, secondary: place.address, place }; });
}

export async function photonReverse(p: LatLng): Promise<Place | null> {
  const j = await getJson(`${PHOTON}/reverse?lat=${p.lat}&lon=${p.lng}&lang=en`, undefined, 8000);
  const f = j.features?.[0];
  return f ? { ...photonToPlace(f), location: p } : null;
}

// ───────────────────────── nearby (Overpass) ─────────────────────────

export type OsmKind = 'fuel' | 'workshop' | 'hospital' | 'police' | 'food' | 'atm';
const FILTER: Record<OsmKind, string[]> = {
  fuel: ['nwr["amenity"="fuel"]'],
  workshop: ['nwr["shop"~"^(motorcycle|motorcycle_repair)$"]', 'nwr["craft"="motorcycle_repair"]', 'nwr["service:vehicle:motorcycle"="yes"]'],
  hospital: ['nwr["amenity"~"^(hospital|clinic)$"]'],
  police: ['nwr["amenity"="police"]'],
  food: ['nwr["amenity"~"^(restaurant|fast_food|cafe)$"]'],
  atm: ['nwr["amenity"="atm"]', 'nwr["amenity"="bank"]["atm"="yes"]'],
};
const KIND_NAME: Record<OsmKind, string> = { fuel: 'Fuel station', workshop: 'Motorcycle workshop', hospital: 'Hospital', police: 'Police station', food: 'Restaurant', atm: 'ATM' };

export function overpassQuery(kind: OsmKind, at: LatLng, radiusM: number) {
  const parts = FILTER[kind].map((f) => `${f}(around:${radiusM},${at.lat},${at.lng});`).join('');
  return `[out:json][timeout:20];(${parts});out center 40;`;
}

export function parseOverpass(j: any, kind: OsmKind): Place[] {
  return (j.elements ?? []).map((e: any) => {
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
    const t = e.tags ?? {};
    const brand = t.brand && t.name !== t.brand ? ` (${t.brand})` : '';
    return {
      id: `osm-${e.type}${e.id}`,
      name: (t.name ?? t['name:en'] ?? t.brand ?? KIND_NAME[kind]) + brand,
      address: [t['addr:street'], t['addr:city'] ?? t['addr:place']].filter(Boolean).join(', ') || KIND_NAME[kind],
      location: { lat, lng },
    } as Place;
  }).filter((p: Place) => Number.isFinite(p.location.lat) && Number.isFinite(p.location.lng));
}

const PHOTON_TAG: Record<OsmKind, string[]> = {
  fuel: ['amenity:fuel'], workshop: ['shop:motorcycle', 'shop:motorcycle_repair', 'shop:car_repair'], hospital: ['amenity:hospital', 'amenity:clinic'],
  police: ['amenity:police'], food: ['amenity:restaurant', 'amenity:fast_food', 'amenity:cafe'], atm: ['amenity:atm', 'amenity:bank'],
};

async function overpassOnce(kind: OsmKind, at: LatLng, radiusM: number): Promise<Place[]> {
  const q = encodeURIComponent(overpassQuery(kind, at, radiusM));
  let last: unknown = null;
  for (const base of OVERPASS_MIRRORS) {
    try { return parseOverpass(await getJson(`${base}?data=${q}`, undefined, 20000), kind); }
    catch (e) { last = e; }
  }
  throw last ?? new Error('Nearby search failed');
}

/** Photon (search index) as a second source: name-independent tag search near a point. */
export async function photonNearby(kind: OsmKind, at: LatLng): Promise<Place[]> {
  const out: Place[] = [];
  for (const tag of PHOTON_TAG[kind]) {
    const u = new URLSearchParams({ q: KIND_NAME[kind], lat: String(at.lat), lon: String(at.lng), limit: '15', lang: 'en', osm_tag: tag, location_bias_scale: '0.1', zoom: '12' });
    try {
      const j = await getJson(`${PHOTON}/api?${u}`, undefined, 10000);
      for (const f of j.features ?? []) { const p = photonToPlace(f); if (!p.name || p.name === 'Place') p.name = KIND_NAME[kind]; out.push(p); }
    } catch { /* try next tag */ }
  }
  return out;
}

/**
 * Nearby places: Overpass (several mirrors) at 5 km, widened to 15 km and 40 km when nothing is close
 * (rural Sri Lanka), with Photon as a backup. Results are sorted by distance by the caller.
 */
export async function overpassNearby(kind: OsmKind, at: LatLng, _radiusM = 5000): Promise<Place[]> {
  let err: unknown = null;
  for (const r of [5000, 15000, 40000]) {
    try {
      const list = await overpassOnce(kind, at, r);
      if (list.length >= (r < 40000 ? 3 : 1)) return dedupe(list);
    } catch (e) { err = e; break; }
  }
  const backup = await photonNearby(kind, at);
  if (backup.length) return dedupe(backup);
  if (err) throw new Error('Could not reach the free places servers. Check your mobile data and try again.');
  return [];
}

function dedupe(list: Place[]): Place[] {
  const seen = new Set<string>();
  return list.filter((p) => { const k = `${p.name}|${p.location.lat.toFixed(4)}|${p.location.lng.toFixed(4)}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// ───────────────────────── extra search: Nominatim + pasted links / coordinates ─────────────────────────

export async function nominatimSearch(q: string, bias?: LatLng, region = 'lk'): Promise<OsmSuggestion[]> {
  const u = new URLSearchParams({ q, format: 'jsonv2', limit: '8', addressdetails: '0', 'accept-language': 'en' });
  if (region) u.set('countrycodes', region);
  if (bias) u.set('viewbox', `${bias.lng - 0.5},${bias.lat + 0.5},${bias.lng + 0.5},${bias.lat - 0.5}`);
  const j = await getJson(`${NOMINATIM}/search?${u}`, undefined, 10000);
  return (Array.isArray(j) ? j : []).map((r: any) => {
    const parts = String(r.display_name ?? '').split(', ');
    const place: Place = { id: `nom-${r.osm_type}${r.osm_id}`, name: r.name || parts[0] || 'Place', address: parts.slice(1, 4).join(', '), location: { lat: +r.lat, lng: +r.lon } };
    return { placeId: place.id, main: place.name, secondary: place.address, place };
  });
}

/**
 * Coordinates or a Google Maps link pasted by the rider, e.g. "6.9123, 81.2345",
 * "https://www.google.com/maps/place/EFI+Bike+House/@6.91,81.23,17z/data=!3d6.9123!4d81.2345", "…?q=6.91,81.23".
 */
export function parseLocationText(text: string): Place | null {
  const t = text.trim();
  const num = '(-?\\d{1,2}\\.\\d+)';
  const pick = (lat: number, lng: number, name?: string): Place | null =>
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { id: `pin-${lat.toFixed(6)},${lng.toFixed(6)}`, name: name || 'Pasted location', address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, location: { lat, lng } } : null;
  let name: string | undefined;
  const nm = /\/maps\/place\/([^/@?]+)/.exec(t);
  if (nm) name = decodeURIComponent(nm[1].replace(/\+/g, ' '));
  let m = new RegExp(`!3d${num}!4d(-?\\d{1,3}\\.\\d+)`).exec(t);           // exact place pin
  if (m) return pick(+m[1], +m[2], name);
  m = new RegExp(`[?&](?:q|query|destination|ll|daddr)=${num},\\s*(-?\\d{1,3}\\.\\d+)`).exec(t);
  if (m) return pick(+m[1], +m[2], name);
  m = new RegExp(`@${num},(-?\\d{1,3}\\.\\d+)`).exec(t);                  // map centre
  if (m) return pick(+m[1], +m[2], name);
  m = new RegExp(`^${num}\\s*[,\\s]\\s*(-?\\d{1,3}\\.\\d+)$`).exec(t);   // bare "lat, lng"
  if (m) return pick(+m[1], +m[2]);
  return null;
}
export const isShortMapsLink = (t: string) => /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//.test(t.trim());
