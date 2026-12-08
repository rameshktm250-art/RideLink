import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseGraph, routeThrough } from '../src/lib/offline/roadGraph';

const buf = readFileSync('tests/fixtures/mini.bin');
const g = parseGraph(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const P = (r: number, c: number) => ({ lat: 6.03 + r * 0.001, lng: 80.21 + c * 0.001 });

describe('offline router', () => {
  it('reads the network and leaves out expressways', () => {
    expect(g.nV).toBe(25);
    expect(g.names).not.toContain('Expressway');
  });
  it('routes along streets with turn instructions', () => {
    const r = routeThrough(g, [P(0, 0), P(4, 3)])!;
    expect(r).toBeTruthy();
    expect(r.distanceM).toBeGreaterThan(700); // 4 rows + 3 cols of ~110 m, no diagonal shortcut
    expect(r.distanceM).toBeLessThan(900);
    expect(r.steps[0].maneuver).toBe('DEPART');
    expect(r.steps.some((s) => /^Turn (left|right) onto /.test(s.instruction))).toBe(true);
    expect(r.steps.at(-1)!.endAlongM).toBeCloseTo(r.distanceM, 0);
  });
  it('respects one-way streets', () => {
    // Row 2 runs one-way east: going west along it is not allowed, so the route must leave that row
    const r = routeThrough(g, [{ lat: 6.032, lng: 80.2135 }, { lat: 6.032, lng: 80.2105 }])!;
    expect(r.distanceM).toBeGreaterThan(400);
  });
  it('snaps points that are off the road', () => {
    const r = routeThrough(g, [{ lat: 6.0303, lng: 80.2104 }, { lat: 6.0337, lng: 80.2112 }]);
    expect(r).toBeTruthy();
  });
  it('goes via stops', () => {
    const direct = routeThrough(g, [P(0, 0), P(0, 4)])!;
    const viaTop = routeThrough(g, [P(0, 0), P(4, 2), P(0, 4)])!;
    expect(viaTop.distanceM).toBeGreaterThan(direct.distanceM + 600);
  });
});
