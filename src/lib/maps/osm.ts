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
  const j = await getJson(VALHALLA, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(valhallaBody(req)) });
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

export async function overpassNearby(kind: OsmKind, at: LatLng, radiusM = 6000): Promise<Place[]> {
  const j = await getJson(OVERPASS, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(overpassQuery(kind, at, radiusM))}` }, 25000);
  return parseOverpass(j, kind);
}
