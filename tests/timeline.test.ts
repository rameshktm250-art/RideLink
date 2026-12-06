import { describe, it, expect } from 'vitest';
import { buildDay, placeStats, insights } from '../src/lib/data/timeline';
import { destination } from '../src/lib/geo';
import type { Trip } from '../src/lib/data/types';

const home = { lat: 6.87, lng: 79.89 }, shop = destination(home, 90, 8000), cafe = destination(shop, 0, 3000);
const T = (h: number, m = 0) => new Date(2026, 10, 11, h, m).getTime();
const trip = (id: string, from: typeof home, to: typeof home, s: number, e: number, fromName: string, destName: string, km = 8): Trip => ({
  id, startedAt: s, endedAt: e, destName, fromName, distanceKm: km, durationS: (e - s) / 1000, avgSpeedKmh: 30, maxSpeedKmh: 60,
  track: [[from.lat, from.lng, 0, 0], [to.lat, to.lng, (e - s) / 1000, 0]], kind: 'free',
});

describe('timeline day', () => {
  const a = trip('a', home, shop, T(12, 30), T(12, 59), 'Home', 'DPMC Workshop');
  const b = trip('b', shop, cafe, T(15, 19), T(16, 2), 'DPMC Workshop', 'Nethmina Stationery');
  it('turns rides into visit → ride → visit → ride → visit, with stay times', () => {
    const d = buildDay([b, a]);
    expect(d.map((e) => e.type)).toEqual(['visit', 'ride', 'visit', 'ride', 'visit']);
    const stay = d[2] as any;
    expect(stay).toMatchObject({ name: 'DPMC Workshop', start: T(12, 59), end: T(15, 19) });
  });
  it('shows missing travel when the next ride starts somewhere else', () => {
    const c = trip('c', cafe, home, T(18), T(18, 30), 'Somewhere else', 'Home');
    const far = { ...c, track: [[destination(cafe, 180, 5000).lat, destination(cafe, 180, 5000).lng, 0, 0], [home.lat, home.lng, 1800, 0]] as Trip['track'] };
    const d = buildDay([a, b, far]);
    const gap = d.find((e) => e.type === 'gap') as any;
    expect(gap.km).toBeCloseTo(5, 0);
  });
  it('ranks most-visited places and builds insights', () => {
    const next = trip('d', home, shop, T(12, 30) + 86400000, T(13) + 86400000, 'Home', 'DPMC Workshop');
    const p = placeStats([a, b, next]);
    expect(p[0].name).toBe('DPMC Workshop');
    expect(p[0].visits).toBe(2);
    const ins = insights([a, b, next], T(20) + 86400000);
    expect(ins.rides).toBe(3);
    expect(ins.last14[13].km).toBe(8);
    expect(ins.longest).toBeTruthy();
  });
});
