import { describe, it, expect, vi, afterEach } from 'vitest';
import { expresswayHit, bikeIssue, mainRoads, routeBadges } from '../src/lib/maps/bikeRules';
import { parseRoutesResponse, computeRoutes, NoBikeRouteError } from '../src/lib/maps/routes';
import { formatPlate } from '../src/components/BikeBits';
import { encodePolyline, destination } from '../src/lib/geo';
import type { Route } from '../src/lib/nav/types';

// these tests exercise the Google path explicitly
vi.mock('../src/lib/maps/engine', () => ({ engine: () => 'google', isDemo: () => false }));

describe('Sri Lanka expressway detection', () => {
  it.each([
    'Take the ramp onto Southern Expressway',
    'Merge onto E01',
    'Continue on E 03',
    'Use the left lane to take the Outer Circular Hwy',
    'Keep right toward OCH',
    'Turn left onto Colombo - Katunayake Expressway',
    'Take the exit onto Central Expy',
  ])('flags "%s"', (t) => expect(expresswayHit(t)).not.toBeNull());

  it.each([
    'Turn left onto Galle Rd/A2',
    'Head east on Duplication Rd',
    'Continue onto Kandy Rd/A1',
    'Turn right onto Elm Lane',
    'At the roundabout, take the 2nd exit onto B 435',
    'Slight right to stay on Highlevel Rd',
  ])('allows "%s"', (t) => expect(expresswayHit(t)).toBeNull());

  it('explains why a route is not allowed', () => {
    const r = { summary: 'E01', steps: [] } as unknown as Route;
    expect(bikeIssue(r)).toMatch(/not allowed/);
  });
});

const steps = (names: [string, number][]) => names.map(([road, d], i) => ({ maneuver: 'STRAIGHT', instruction: `Continue onto ${road}`, roadName: road, distanceM: d, durationS: d / 10, startAlongM: 0, endAlongM: 0 })) as Route['steps'];

describe('route summaries', () => {
  it('lists the two longest roads in driving order', () => {
    expect(mainRoads({ steps: steps([['Lane A', 100], ['Galle Rd', 5000], ['Lane B', 200], ['A4', 3000]]) })).toEqual(['Galle Rd', 'A4']);
  });
  it('badges fastest and shortest like Google Maps', () => {
    const mk = (d: number, t: number) => ({ distanceM: d, durationS: t, trafficDurationS: t, labels: [] }) as unknown as Route;
    expect(routeBadges([mk(10000, 900), mk(9000, 1200)])).toEqual([['Fastest'], ['Shortest']]);
    expect(routeBadges([mk(10000, 900)])).toEqual([[]]);
  });
});

describe('number plates', () => {
  it('normalises Sri Lankan plates', () => {
    expect(formatPlate('wpbkx1234')).toBe('WP BKX-1234');
    expect(formatPlate('WP BKX 1234')).toBe('WP BKX-1234');
    expect(formatPlate('bhk-5678')).toBe('BHK-5678');
    expect(formatPlate('custom 1')).toBe('CUSTOM 1');
  });
});

// ── Routes API parsing + legality filter with a mocked fetch ──
const start = { lat: 6.9, lng: 79.86 };
const end = destination(start, 90, 3000);
const poly = encodePolyline([start, destination(start, 90, 1500), end]);
const apiRoute = (instr: string, label = 'DEFAULT_ROUTE') => ({
  distanceMeters: 3000, duration: '600s', staticDuration: '480s', description: 'Test', routeLabels: [label],
  polyline: { encodedPolyline: poly },
  travelAdvisory: { speedReadingIntervals: [{ startPolylinePointIndex: 0, endPolylinePointIndex: 1, speed: 'SLOW' }, { startPolylinePointIndex: 1, endPolylinePointIndex: 2 }] },
  legs: [{ steps: [{ distanceMeters: 1500, staticDuration: '240s', navigationInstruction: { maneuver: 'DEPART', instructions: 'Head east on Galle Rd' } }, { distanceMeters: 1500, staticDuration: '240s', navigationInstruction: { maneuver: 'TURN_LEFT', instructions: instr } }] }],
});

describe('Routes API response', () => {
  it('reads traffic, labels, roads and legality', () => {
    const [r] = parseRoutesResponse({ routes: [apiRoute('Turn left onto Kandy Rd')] }, 'TWO_WHEELER');
    expect(r.durationS).toBe(480);
    expect(r.trafficDurationS).toBe(600);
    expect(r.traffic?.[0]).toEqual({ start: 0, end: 1, speed: 'SLOW' });
    expect(r.traffic?.[1].speed).toBe('NORMAL');
    expect(r.labels).toEqual(['DEFAULT_ROUTE']);
    expect(r.roads).toContain('Galle Rd');
    expect(r.bikeIssue).toBeUndefined();
  });
});

describe('computeRoutes legality filter', () => {
  afterEach(() => vi.unstubAllGlobals());
  const respond = (...bodies: any[]) => {
    const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: any) => {
      calls.push(JSON.parse(init.body));
      const b = bodies[Math.min(calls.length - 1, bodies.length - 1)];
      return { ok: true, status: 200, json: async () => b } as any;
    }));
    return calls;
  };

  it('asks Google for two-wheeler, traffic-aware, avoiding highways and tolls, and hides expressway routes', async () => {
    const calls = respond({ routes: [apiRoute('Merge onto Southern Expressway'), apiRoute('Turn left onto Kandy Rd', 'DEFAULT_ROUTE_ALTERNATE')] });
    const rs = await computeRoutes({ origin: start, destination: end, preferTwoWheeler: true, avoidHighways: true, avoidTolls: true });
    expect(calls[0].travelMode).toBe('TWO_WHEELER');
    expect(calls[0].routingPreference).toBe('TRAFFIC_AWARE');
    expect(calls[0].routeModifiers).toMatchObject({ avoidHighways: true, avoidTolls: true });
    expect(rs).toHaveLength(1);
    expect(rs[0].steps[1].instruction).toMatch(/Kandy/);
  });

  it('retries with every avoidance on, then refuses rather than send an expressway to the dash', async () => {
    const calls = respond({ routes: [apiRoute('Merge onto E01')] }, { routes: [apiRoute('Merge onto E01')] });
    await expect(computeRoutes({ origin: start, destination: end, preferTwoWheeler: true })).rejects.toBeInstanceOf(NoBikeRouteError);
    expect(calls).toHaveLength(2);
    expect(calls[1].routeModifiers).toMatchObject({ avoidHighways: true, avoidTolls: true });
  });
});
