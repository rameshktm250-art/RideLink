import { describe, expect, it } from 'vitest';
import { dueInfo, fuelStats } from '../src/lib/data/maintenance';
import { formatDistance, formatDuration } from '../src/lib/format';
import { parseRoutesResponse } from '../src/lib/maps/routes';
import { encodePolyline, destination } from '../src/lib/geo';
import { parseHex } from '../src/lib/ble/webBluetooth';
import { routeFromWaypoints } from '../src/lib/nav/synthetic';

describe('maintenance', () => {
  const item = { id: '1', bikeId: 'b', type: 'oil' as const, title: 'Oil', everyKm: 5000, everyDays: 365, lastDoneKm: 1000, lastDoneDate: '2026-01-01' };
  it('flags ok / soon / overdue by km and by date', () => {
    expect(dueInfo(item, 2000, new Date('2026-02-01')).status).toBe('ok');
    expect(dueInfo(item, 5700, new Date('2026-02-01')).status).toBe('soon');
    expect(dueInfo(item, 6100, new Date('2026-02-01')).status).toBe('overdue');
    expect(dueInfo(item, 2000, new Date('2027-02-01')).status).toBe('overdue');
  });
  it('computes fill-to-fill consumption', () => {
    const s = fuelStats([
      { id: 'a', bikeId: 'b', date: '', odometerKm: 1000, litres: 10, cost: 1000 },
      { id: 'b', bikeId: 'b', date: '', odometerKm: 1300, litres: 8, cost: 800 },
      { id: 'c', bikeId: 'b', date: '', odometerKm: 1600, litres: 7, cost: 700 },
    ]);
    expect(s.kmPerL).toBeCloseTo(600 / 15, 5);
    expect(s.costPerKm).toBeCloseTo(1500 / 600, 5);
  });
});

describe('format', () => {
  it('formats distance and duration', () => {
    expect(formatDistance(420)).toBe('420 m'); expect(formatDistance(1500)).toBe('1.5 km'); expect(formatDistance(1609.344, 'imperial')).toBe('1.0 mi');
    expect(formatDuration(59 * 60)).toBe('59 min'); expect(formatDuration(3900)).toBe('1 h 5 min');
  });
});

describe('Routes API parsing', () => {
  it('maps maneuvers, normalises step distances to the polyline', () => {
    const a = { lat: 6.03, lng: 80.21 }; const b = destination(a, 0, 500); const c = destination(b, 90, 500);
    const json = { routes: [{
      distanceMeters: 1000, duration: '180s', staticDuration: '170s', description: 'Via Test Rd',
      polyline: { encodedPolyline: encodePolyline([a, b, c]) },
      legs: [{ steps: [
        { distanceMeters: 500, staticDuration: '85s', navigationInstruction: { maneuver: 'DEPART', instructions: 'Head north on Test Rd' } },
        { distanceMeters: 500, staticDuration: '85s', navigationInstruction: { maneuver: 'TURN_RIGHT', instructions: 'Turn right onto Olcott Mawatha' } },
      ] }],
    }] };
    const [r] = parseRoutesResponse(json, 'DRIVE');
    expect(r.steps.map((s) => s.maneuver)).toEqual(['DEPART', 'TURN_RIGHT']);
    expect(r.steps[1].roadName).toBe('Olcott Mawatha');
    expect(r.steps[1].endAlongM).toBeCloseTo(r.distanceM, 3);
    expect(r.trafficDurationS).toBe(180);
    expect(r.durationS).toBe(170);
  });
});

describe('misc', () => {
  it('parses hex', () => { expect([...parseHex('0x01 ff,A0')]).toEqual([1, 255, 160]); expect(() => parseHex('abc')).toThrow(); });
  it('routeFromWaypoints derives a U-turn', () => {
    const a = { lat: 6, lng: 80 }; const b = destination(a, 0, 300); const c = destination(b, 180, 300);
    expect(routeFromWaypoints([a, b, c]).steps[1].maneuver).toMatch(/UTURN/);
  });
});

import { googleMapsNavUrl } from '../src/lib/maps/places';
describe('Google Maps hand-off URL', () => {
  it('omits origin, caps waypoints at 3, encodes the pipe', () => {
    const v = [1, 2, 3, 4].map((i) => ({ lat: i, lng: i }));
    const u = new URL(googleMapsNavUrl({ lat: 6.1, lng: 80.2 }, v, true));
    expect(u.searchParams.get('origin')).toBeNull();
    expect(u.searchParams.get('dir_action')).toBe('navigate');
    expect(u.searchParams.get('travelmode')).toBe('two-wheeler');
    expect(u.searchParams.get('waypoints')!.split('|')).toHaveLength(3);
    expect(u.search).toContain('%7C');
  });
});
