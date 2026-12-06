import { describe, it, expect } from 'vitest';
import { NavEngine } from '../src/lib/nav/engine';
import { routeFromWaypoints } from '../src/lib/nav/synthetic';
import { destination, haversine } from '../src/lib/geo';
import type { Maneuver } from '../src/lib/nav/types';

const A = { lat: 6.87, lng: 81.24 };
const B = destination(A, 0, 1500);          // last turn
const C = destination(B, 90, 1200);         // road route ends here (long final straight)
const SHOP = destination(C, 0, 60);         // shop set back 60 m north of the road end, on the LEFT when heading east

function ride(target: typeof SHOP | null) {
  const r = routeFromWaypoints([A, B, C]);
  const e = new NavEngine();
  const payloads: { m: Maneuver; kind: string; d: number }[] = [];
  const events: string[] = [];
  e.subscribe((_s, ev) => { if (ev) events.push(ev.type); const p = e.toDashPayload(); payloads.push({ m: p.maneuver, kind: p.kind, d: p.distanceToTurnM }); });
  e.start(r, 0, true, target ? { location: target, name: 'EFI Bike House' } : null);
  let t = 0;
  const step = (pos: typeof A, heading: number, speed = 8) => e.update({ pos, speed, heading, accuracy: 5, t: (t += 2000) });
  for (let d = 0; d <= 1500; d += 50) step(destination(A, 0, d), 0);
  for (let d = 0; d <= 1200; d += 50) step(destination(B, 90, d), 90);
  return { e, payloads, events, step };
}

describe('arriving at the real destination', () => {
  it('never shows the finish flag on the long final straight', () => {
    const { payloads } = ride(SHOP);
    const finalStraight = payloads.filter((p) => p.kind === 'turn').slice(-20);
    expect(finalStraight.every((p) => p.m !== 'ARRIVE')).toBe(true);
  });
  it('at the end of the road, points left towards the shop and keeps guiding', () => {
    const { e, events } = ride(SHOP);
    expect(e.snapshot.status).toBe('approach');
    expect(['TURN_LEFT', 'TURN_SHARP_LEFT', 'TURN_SLIGHT_LEFT']).toContain(e.snapshot.nextManeuver);
    expect(e.snapshot.nextInstruction).toMatch(/EFI Bike House on your left/);
    expect(e.toDashPayload().kind).toBe('turn');
    expect(events).not.toContain('arrived');
  });
  it('shows the flag only on reaching the shop', () => {
    const { e, events, step } = ride(SHOP);
    step(destination(C, 0, 30), 0);
    expect(e.snapshot.status).toBe('approach');
    expect(e.snapshot.nextManeuver).toBe('STRAIGHT');
    step(destination(C, 0, 52), 0);
    expect(events).toContain('arrived');
    expect(e.toDashPayload()).toMatchObject({ kind: 'arrived', maneuver: 'ARRIVE' });
  });
  it('counts as arrived when parked close to the pin', () => {
    const { events, step } = ride(SHOP);
    step(destination(C, 0, 30), 0, 0);
    expect(events).toContain('arrived');
  });
  it('leaving the road towards the shop does not trigger a reroute', () => {
    const r = routeFromWaypoints([A, B, C]);
    const e = new NavEngine(); const ev: string[] = [];
    e.subscribe((_s, x) => x && ev.push(x.type));
    e.start(r, 0, true, { location: SHOP, name: 'Shop' });
    let t = 0;
    for (let d = 0; d <= 1500; d += 50) e.update({ pos: destination(A, 0, d), speed: 8, heading: 0, accuracy: 5, t: (t += 2000) });
    for (let d = 0; d <= 1100; d += 50) e.update({ pos: destination(B, 90, d), speed: 8, heading: 90, accuracy: 5, t: (t += 2000) });
    const lane = destination(B, 90, 1150);
    for (let k = 1; k <= 4; k++) e.update({ pos: destination(lane, 20, k * 12), speed: 5, heading: 20, accuracy: 5, t: (t += 2000) });
    expect(ev).not.toContain('reroute');
    expect(haversine(destination(lane, 20, 48), SHOP)).toBeLessThan(150);
  });
  it('without a separate pin (old behaviour) still arrives at the route end', () => {
    const { events } = ride(null);
    expect(events).toContain('arrived');
  });
});
