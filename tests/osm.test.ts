vi.hoisted(() => { const m = new Map<string, string>(); (globalThis as any).localStorage ??= { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; (globalThis as any).document ??= { documentElement: { classList: { toggle() {} }, style: { setProperty() {} } } }; });
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { encodePolyline, decodePolyline, destination } from '../src/lib/geo';
import { parseValhallaResponse, valhallaBody, valhallaManeuver, photonToPlace, parseOverpass, overpassQuery } from '../src/lib/maps/osm';
import { computeRoutes, NoBikeRouteError } from '../src/lib/maps/routes';
import { useSettings } from '../src/state/settings';
import { NavEngine } from '../src/lib/nav/engine';

const A = { lat: 6.9271, lng: 79.8612 };
const B = destination(A, 90, 1000);
const C = destination(B, 0, 800);
const D = destination(C, 90, 600);

// Valhalla-shaped trip: precision-6 shape, maneuvers with shape indices, destination maneuver last
function trip(names: string[], legs: { pts: typeof A[]; mans: [number, string, number, number][] }[], time = 300) {
  return {
    summary: { length: 2.4, time, has_toll: false, has_ferry: false },
    legs: legs.map((l) => ({ shape: encodePolyline(l.pts, 6), maneuvers: l.mans.map(([type, instruction, b, e], i) => ({ type, instruction, begin_shape_index: b, end_shape_index: e, street_names: names[i] ? [names[i]] : undefined, time: 60 })) })),
  };
}

describe('polyline precision 6', () => {
  it('round-trips', () => {
    const p = decodePolyline(encodePolyline([A, B, C], 6), 6);
    expect(p[2].lat).toBeCloseTo(C.lat, 6);
  });
});

describe('Valhalla parsing', () => {
  const one = trip(['Galle Road', 'Duplication Road', ''], [{ pts: [A, B, C, D], mans: [[1, 'Drive east on Galle Road.', 0, 1], [15, 'Turn left onto Duplication Road.', 1, 2], [10, 'Turn right.', 2, 3], [4, 'You have arrived.', 3, 3]] }]);
  it('builds steps in metres with maneuvers mapped and the arrival marker dropped', () => {
    const [r] = parseValhallaResponse({ trip: one });
    expect(r.travelMode).toBe('OSM_MOTORCYCLE');
    expect(r.steps.map((s) => s.maneuver)).toEqual(['DEPART', 'TURN_LEFT', 'TURN_RIGHT']);
    expect(r.steps[1].startAlongM).toBeCloseTo(1000, -1);
    expect(r.steps[2].startAlongM).toBeCloseTo(1800, -1);
    expect(r.steps[2].endAlongM).toBeCloseTo(r.distanceM, 3);
    expect(r.durationS).toBe(300);
    expect(r.roads).toContain('Galle Road');
    expect(r.bikeIssue).toBeUndefined();
  });
  it('reads alternates and flags expressway alternatives', () => {
    const exp = trip(['Southern Expressway'], [{ pts: [A, D], mans: [[1, 'Take the Southern Expressway.', 0, 1], [4, 'Arrive', 1, 1]] }], 200);
    const rs = parseValhallaResponse({ trip: one, alternates: [{ trip: exp }] });
    expect(rs).toHaveLength(2);
    expect(rs[1].bikeIssue).toMatch(/expressway/i);
  });
  it('joins multi-stop legs without duplicating the shared point', () => {
    const t = trip(['a', 'b', 'c', 'd'], [
      { pts: [A, B], mans: [[1, 'Start', 0, 1], [4, 'Stop 1', 1, 1]] },
      { pts: [B, C, D], mans: [[1, 'Go on', 0, 1], [10, 'Right', 1, 2], [4, 'Arrive', 2, 2]] },
    ]);
    const [r] = parseValhallaResponse({ trip: t });
    expect(r.path).toHaveLength(4);
    expect(r.steps).toHaveLength(3);
    expect(r.steps[1].startAlongM).toBeCloseTo(1000, -1);
    expect(r.steps[2].startAlongM).toBeCloseTo(1800, -1);
  });
  it('the navigation engine can follow a Valhalla route to arrival', () => {
    const [r] = parseValhallaResponse({ trip: one });
    const e = new NavEngine(); const events: string[] = [];
    e.subscribe((_s, ev) => ev && events.push(ev.type));
    e.start(r, 0);
    let t = 0;
    for (let d = 0; d <= r.distanceM; d += 40) {
      const k = r.cum.findIndex((c) => c >= d);
      const p = r.path[Math.max(0, k)];
      e.update({ pos: p, speed: 10, heading: null, accuracy: 5, t: (t += 4000) });
    }
    e.update({ pos: D, speed: 0, heading: null, accuracy: 5, t: t + 4000 });
    expect(events).toContain('arrived');
  });
  it('maps every Valhalla maneuver type to something drawable', () => {
    for (let t = 0; t <= 43; t++) { const m = valhallaManeuver(t); if (![4, 5, 6].includes(t)) expect(m).toBeTruthy(); }
  });
  it('asks for motorcycle costing with avoidances and alternatives', () => {
    const b = valhallaBody({ origin: A, destination: D, avoidHighways: true, avoidTolls: true });
    expect(b.costing).toBe('motorcycle');
    expect(b.costing_options.motorcycle).toMatchObject({ use_highways: 0, use_tolls: 0 });
    expect(b.alternates).toBe(2);
    expect(b.locations[0]).toEqual({ lat: A.lat, lon: A.lng, type: 'break' });
    expect(valhallaBody({ origin: A, destination: D, via: [B] }).alternates).toBeUndefined();
  });
});

describe('free routing through computeRoutes', () => {
  beforeEach(() => useSettings.getState().set('engine', 'osm'));
  afterEach(() => vi.unstubAllGlobals());
  it('posts to Valhalla and filters expressway routes; refuses if only expressways exist', async () => {
    const ok = trip(['Kandy Road'], [{ pts: [A, B, D], mans: [[1, 'Head east on Kandy Road.', 0, 2], [4, 'Arrive', 2, 2]] }]);
    const bad = trip(['E03'], [{ pts: [A, D], mans: [[1, 'Merge onto E03.', 0, 1], [4, 'Arrive', 1, 1]] }]);
    const calls: any[] = [];
    let reply: any = { trip: bad, alternates: [{ trip: ok }] };
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => reply } as any; }));
    const rs = await computeRoutes({ origin: A, destination: D, avoidHighways: true, avoidTolls: true });
    expect(calls[0].url).toContain('valhalla');
    expect(rs).toHaveLength(1);
    expect(rs[0].roads).toContain('Kandy Road');
    reply = { trip: bad };
    await expect(computeRoutes({ origin: A, destination: D })).rejects.toBeInstanceOf(NoBikeRouteError);
  });
});

describe('Photon and Overpass parsing', () => {
  it('turns a Photon feature into a place', () => {
    const p = photonToPlace({ geometry: { coordinates: [80.217, 6.0268] }, properties: { name: 'Galle Fort', city: 'Galle', state: 'Southern Province', osm_type: 'W', osm_id: 1 } });
    expect(p).toMatchObject({ name: 'Galle Fort', address: 'Galle, Southern Province', location: { lat: 6.0268, lng: 80.217 } });
    const q = photonToPlace({ geometry: { coordinates: [79.86, 6.9] }, properties: { street: 'Galle Road', housenumber: '12', city: 'Colombo' } });
    expect(q.name).toBe('12 Galle Road');
  });
  it('builds a radius query and reads nodes and ways (centre)', () => {
    expect(overpassQuery('fuel', A, 5000)).toContain('"amenity"="fuel"](around:5000,6.9271,79.8612)');
    const ps = parseOverpass({ elements: [
      { type: 'node', id: 1, lat: 6.9, lon: 79.8, tags: { name: 'Ceypetco', brand: 'CPC', 'addr:city': 'Colombo' } },
      { type: 'way', id: 2, center: { lat: 6.91, lon: 79.81 }, tags: {} },
    ] }, 'fuel');
    expect(ps[0].name).toBe('Ceypetco (CPC)');
    expect(ps[1].name).toBe('Fuel station');
    expect(ps[1].location).toEqual({ lat: 6.91, lng: 79.81 });
  });
});
