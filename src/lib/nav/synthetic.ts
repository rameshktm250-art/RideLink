import type { LatLng } from '../geo';
import { bearing, cumulativeDistances, destination, haversine } from '../geo';
import type { Maneuver, Route, RouteStep } from './types';

function maneuverFor(delta: number): { m: Maneuver; verb: string } {
  const a = Math.abs(delta);
  const left = delta < 0;
  if (a < 20) return { m: 'STRAIGHT', verb: 'Continue straight' };
  if (a < 55) return { m: left ? 'TURN_SLIGHT_LEFT' : 'TURN_SLIGHT_RIGHT', verb: `Bear ${left ? 'left' : 'right'}` };
  if (a < 125) return { m: left ? 'TURN_LEFT' : 'TURN_RIGHT', verb: `Turn ${left ? 'left' : 'right'}` };
  if (a < 165) return { m: left ? 'TURN_SHARP_LEFT' : 'TURN_SHARP_RIGHT', verb: `Sharp ${left ? 'left' : 'right'}` };
  return { m: left ? 'UTURN_LEFT' : 'UTURN_RIGHT', verb: 'Make a U-turn' };
}

/** Build a Route from corner points; turns are derived from heading change. Used for offline demo + tests. */
export function routeFromWaypoints(points: LatLng[], opts: { speedKmh?: number; id?: string; summary?: string; names?: string[] } = {}): Route {
  const speed = (opts.speedKmh ?? 35) / 3.6;
  const cum = cumulativeDistances(points);
  const total = cum[cum.length - 1];
  const steps: RouteStep[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = cum[i + 1] - cum[i];
    const name = opts.names?.[i] ?? `Test Street ${i + 1}`;
    let maneuver: Maneuver = 'DEPART';
    let verb = 'Head out';
    if (i > 0) {
      const delta = ((bearing(points[i], points[i + 1]) - bearing(points[i - 1], points[i]) + 540) % 360) - 180;
      ({ m: maneuver, verb } = maneuverFor(delta));
    }
    steps.push({
      maneuver, instruction: `${verb} onto ${name}`, roadName: name,
      distanceM: len, durationS: len / speed, startAlongM: cum[i], endAlongM: cum[i + 1],
    });
  }
  return {
    id: opts.id ?? 'synthetic', summary: opts.summary ?? 'Synthetic test route',
    distanceM: total, durationS: total / speed, path: points, steps, cum,
    travelMode: 'DEMO', warnings: ['Synthetic route for testing — not following real roads.'],
  };
}

/** A figure-of-eight-free loop with 6 turns, ~3 km, centred on `centre`. */
export function demoLoop(centre: LatLng): Route {
  const A = destination(centre, 225, 600);   // SW corner
  const B = destination(A, 0, 700);          // north
  const C = destination(B, 90, 450);         // east
  const D = destination(C, 0, 350);          // north
  const E = destination(D, 90, 500);         // east
  const F = destination(E, 180, 1100);       // south
  const G = destination(F, 270, 300);        // west
  const pts = [A, B, C, D, E, F, G];
  return routeFromWaypoints(pts, {
    names: ['Fort Road', 'Church Street', 'Hospital Road', 'Lighthouse Street', 'Rampart Street', 'Beach Road'],
    summary: 'Synthetic test loop',
  });
}

export { haversine };
