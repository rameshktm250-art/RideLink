import type { Route } from '../nav/types';

/**
 * Sri Lanka: motorcycles may not enter E-grade expressways (E01 Southern, E02 Outer Circular, E03 Katunayake,
 * E04 Central, E06 Ruwanpura …). Google's avoidHighways/avoidTolls only *bias* the result, so every route is
 * checked again here and any that touches an expressway is flagged and hidden from the rider and the dashboard.
 */
const EXPRESSWAY = [
  /\bexpressway\b/i,
  /\bexpy\.?\b/i,
  /\bE\s?-?0?[1-9]\d?\b(?![\w-])/,          // E01, E 03, E-04 (upper-case only, so "e" in text never matches)
  /outer\s+circular/i,
  /\bOCH\b/,
  /\bentrance\s+to\s+the\s+expressway\b/i,
  /\binterchange\b.*\bexpressway\b/i,
];

export function expresswayHit(text: string): string | null {
  for (const re of EXPRESSWAY) { const m = re.exec(text); if (m) return m[0]; }
  return null;
}

/** Returns a human reason if any step of the route looks like an expressway, else undefined. */
export function bikeIssue(route: Pick<Route, 'steps' | 'summary'>): string | undefined {
  const texts = [route.summary, ...route.steps.flatMap((s) => [s.instruction, s.roadName])];
  for (const t of texts) {
    const hit = t && expresswayHit(t);
    if (hit) return `Uses an expressway (${hit}). Motorcycles are not allowed on Sri Lankan expressways.`;
  }
  return undefined;
}

/** Top roads by distance (for the "via Galle Rd, A2" line), in route order. */
export function mainRoads(route: Pick<Route, 'steps'>, n = 2): string[] {
  const byRoad = new Map<string, { d: number; first: number }>();
  route.steps.forEach((s, i) => {
    const r = s.roadName?.trim(); if (!r) return;
    const e = byRoad.get(r) ?? { d: 0, first: i };
    e.d += s.distanceM; byRoad.set(r, e);
  });
  return [...byRoad.entries()].sort((a, b) => b[1].d - a[1].d).slice(0, n).sort((a, b) => a[1].first - b[1].first).map(([r]) => r);
}

/** Badges like Google Maps: Fastest / Shortest / Fuel-saving. */
export function routeBadges(routes: Route[]): string[][] {
  if (!routes.length) return [];
  const t = (r: Route) => r.trafficDurationS ?? r.durationS;
  const fastest = Math.min(...routes.map(t));
  const shortest = Math.min(...routes.map((r) => r.distanceM));
  return routes.map((r) => {
    const b: string[] = [];
    if (routes.length > 1 && t(r) === fastest) b.push('Fastest');
    if (routes.length > 1 && r.distanceM === shortest) b.push('Shortest');
    if (r.labels?.includes('FUEL_EFFICIENT')) b.push('Fuel-saving');
    return b;
  });
}
