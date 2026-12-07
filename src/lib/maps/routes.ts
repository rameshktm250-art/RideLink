import type { LatLng } from '../geo';
import { cumulativeDistances, decodePolyline } from '../geo';
import type { Maneuver, Route, RouteStep, TrafficSpan } from '../nav/types';
import { MAPS_KEY, hasMapsKey } from './loader';
import { useSettings } from '../../state/settings';
import { bikeIssue, mainRoads } from './bikeRules';
import { engine } from './engine';
import { valhallaRoutes } from './osm';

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
  /** live-traffic ETA + coloured traffic on the line (Google bills this as a higher SKU; still inside the free cap for one rider) */
  trafficAware?: boolean;
  /** drop routes that use roads motorcycles may not use (Sri Lankan expressways). Default true. */
  bikeLegalOnly?: boolean;
  language?: string;
  units?: 'METRIC' | 'IMPERIAL';
}

const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const FIELD_MASK = [
  'routes.duration', 'routes.staticDuration', 'routes.distanceMeters', 'routes.description', 'routes.warnings',
  'routes.polyline.encodedPolyline',
  'routes.legs.steps.distanceMeters', 'routes.legs.steps.staticDuration',
  'routes.legs.steps.navigationInstruction',
  'routes.routeLabels', 'routes.travelAdvisory.speedReadingIntervals',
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
    const traffic: TrafficSpan[] = (r.travelAdvisory?.speedReadingIntervals ?? []).map((x: any) => ({
      start: x.startPolylinePointIndex ?? 0, end: x.endPolylinePointIndex ?? 0, speed: x.speed ?? 'NORMAL',
    }));
    const base = {
      id: `${Date.now()}-${ri}`,
      summary: r.description || (ri === 0 ? 'Best route' : `Alternative ${ri}`),
      distanceM: geomTotal,
      durationS: secs(r.staticDuration) || secs(r.duration),
      // duration = with live traffic (when requested), staticDuration = without traffic
      trafficDurationS: r.duration ? secs(r.duration) : undefined,
      path, steps, cum, travelMode: mode,
      warnings: r.warnings ?? [],
      labels: r.routeLabels ?? [],
      traffic: traffic.length ? traffic : undefined,
    } satisfies Route;
    return { ...base, roads: mainRoads(base), bikeIssue: bikeIssue(base) } satisfies Route;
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
  // Google allows routingPreference for DRIVE and TWO_WHEELER.
  if (req.trafficAware !== false) {
    body.routingPreference = 'TRAFFIC_AWARE';
    body.extraComputations = ['TRAFFIC_ON_POLYLINE'];
  }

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

/** On the free map, routes can still come from Google when the rider chose that and added a key. */
export const googleRoutesOn = () => engine() === 'osm' && hasMapsKey && useSettings.getState().routeSource === 'google';

async function googleRaw(req: RouteRequest): Promise<Route[]> {
  if (req.preferTwoWheeler) {
    try { return await call(req, 'TWO_WHEELER'); } catch { /* not available here → car routing */ }
  }
  return call(req, 'DRIVE');
}

async function raw(req: RouteRequest): Promise<Route[]> {
  if (googleRoutesOn()) {
    // Google failed (no signal, quota, bad key): fall back to the free router so the ride never stops
    try { return await googleRaw(req); } catch { return valhallaRoutes(req); }
  }
  if (engine() === 'osm') return valhallaRoutes(req);
  if (req.preferTwoWheeler) {
    try { return await call(req, 'TWO_WHEELER'); } catch { /* not available here → car routing */ }
  }
  return call(req, 'DRIVE');
}

export class NoBikeRouteError extends Error {
  constructor(public routes: Route[]) { super('Google only found routes that use an expressway. Motorcycles are not allowed there. Try adding a stop on a normal road, or a nearby destination.'); }
}

/**
 * Google Routes API (v2). Two-wheeler mode first (supported in Sri Lanka), car mode as fallback.
 * Motorcycle-illegal routes are removed; if nothing legal is left we retry once with every avoidance on,
 * and only then give up with NoBikeRouteError (never silently hand an expressway route to the dashboard).
 */
export async function computeRoutes(req: RouteRequest): Promise<Route[]> {
  const legalOnly = req.bikeLegalOnly !== false;
  let routes = await raw(req);
  if (!legalOnly) return routes;
  let ok = routes.filter((r) => !r.bikeIssue);
  if (!ok.length) {
    routes = await raw({ ...req, avoidHighways: true, avoidTolls: true });
    ok = routes.filter((r) => !r.bikeIssue);
  }
  if (!ok.length) throw new NoBikeRouteError(routes);
  return ok;
}
