import type { LatLng } from '../geo';
import { cumulativeDistances, decodePolyline } from '../geo';
import type { Maneuver, Route, RouteStep } from '../nav/types';
import { MAPS_KEY } from './loader';

export interface RouteRequest {
  origin: LatLng;
  destination: LatLng;
  /** intermediate stops (multi-stop trips). Alternatives are not available when set. */
  via?: LatLng[];
  avoidHighways?: boolean;
  avoidTolls?: boolean;
  avoidFerries?: boolean;
  /** try the two-wheeler travel mode first (only offered by Google in some countries) */
  preferTwoWheeler?: boolean;
  alternatives?: boolean;
  language?: string;
  units?: 'METRIC' | 'IMPERIAL';
}

const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const FIELD_MASK = [
  'routes.duration', 'routes.staticDuration', 'routes.distanceMeters', 'routes.description', 'routes.warnings',
  'routes.polyline.encodedPolyline',
  'routes.legs.steps.distanceMeters', 'routes.legs.steps.staticDuration',
  'routes.legs.steps.navigationInstruction',
].join(',');

const ll = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
const secs = (d?: string) => (d ? parseFloat(d.replace('s', '')) : 0);

function roadFromInstruction(text: string): string {
  const m = /\b(?:onto|on|toward|towards|at)\s+(.+?)(?:\s*\/|$|\n)/i.exec(text);
  return m ? m[1].trim() : '';
}

export function parseRoutesResponse(json: any, mode: Route['travelMode']): Route[] {
  const routes: any[] = json?.routes ?? [];
  return routes.map((r, ri) => {
    const path = decodePolyline(r.polyline.encodedPolyline);
    const cum = cumulativeDistances(path);
    const geomTotal = cum[cum.length - 1] || 1;
    const apiTotal = r.distanceMeters || geomTotal;
    const scale = geomTotal / apiTotal; // normalise API step distances to our polyline geometry
    const steps: RouteStep[] = [];
    let along = 0;
    for (const leg of r.legs ?? []) {
      for (const s of leg.steps ?? []) {
        const d = (s.distanceMeters ?? 0) * scale;
        const nav = s.navigationInstruction;
        const instruction: string = nav?.instructions ?? (steps.length ? 'Continue' : 'Head out');
        steps.push({
          maneuver: ((nav?.maneuver as Maneuver) ?? (steps.length ? 'STRAIGHT' : 'DEPART')),
          instruction,
          roadName: roadFromInstruction(instruction),
          distanceM: d,
          durationS: secs(s.staticDuration),
          startAlongM: along,
          endAlongM: along + d,
        });
        along += d;
      }
    }
    if (steps.length) steps[steps.length - 1].endAlongM = geomTotal; // absorb rounding
    return {
      id: `${Date.now()}-${ri}`,
      summary: r.description || (ri === 0 ? 'Best route' : `Alternative ${ri}`),
      distanceM: geomTotal,
      durationS: secs(r.staticDuration) || secs(r.duration),
      trafficDurationS: mode === 'DRIVE' && r.duration ? secs(r.duration) : undefined,
      path, steps, cum, travelMode: mode,
      warnings: r.warnings ?? [],
    } satisfies Route;
  });
}

async function call(req: RouteRequest, mode: 'TWO_WHEELER' | 'DRIVE'): Promise<Route[]> {
  const body: any = {
    origin: ll(req.origin),
    destination: ll(req.destination),
    travelMode: mode,
    languageCode: req.language ?? 'en-US',
    units: req.units ?? 'METRIC',
    routeModifiers: {
      avoidHighways: !!req.avoidHighways, avoidTolls: !!req.avoidTolls, avoidFerries: !!req.avoidFerries,
    },
  };
  if (req.via?.length) body.intermediates = req.via.map((p) => ({ ...ll(p), via: false }));
  else if (req.alternatives !== false) body.computeAlternativeRoutes = true;
  // Traffic-aware routing is a DRIVE-only option; TWO_WHEELER must not set it.
  if (mode === 'DRIVE') body.routingPreference = 'TRAFFIC_AWARE';

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': MAPS_KEY, 'X-Goog-FieldMask': FIELD_MASK },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    const msg = json?.error?.message ?? `Routes API error ${res.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const routes = parseRoutesResponse(json, mode);
  if (!routes.length) throw new Error('No route found');
  return routes;
}

/** Google Routes API (v2). Tries TWO_WHEELER where requested, falls back to DRIVE if unsupported for the area. */
export async function computeRoutes(req: RouteRequest): Promise<Route[]> {
  if (req.preferTwoWheeler) {
    try { return await call(req, 'TWO_WHEELER'); } catch { /* not available here → car routing */ }
  }
  return call(req, 'DRIVE');
}
