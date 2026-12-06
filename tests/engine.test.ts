import { describe, expect, it } from 'vitest';
import { NavEngine, type EngineEvent, type Fix } from '../src/lib/nav/engine';
import { demoLoop } from '../src/lib/nav/synthetic';
import { destination, pointAtDistance } from '../src/lib/geo';

const centre = { lat: 6.0329, lng: 80.2168 };
const fixAt = (route: ReturnType<typeof demoLoop>, d: number, t = 0): Fix => ({ pos: pointAtDistance(route.path, route.cum, d), speed: 11, accuracy: 5, t });

describe('NavEngine', () => {
  it('builds sensible steps from a synthetic loop', () => {
    const r = demoLoop(centre);
    expect(r.steps.length).toBe(6);
    expect(r.steps[0].maneuver).toBe('DEPART');
    // loop goes N,E,N,E,S,W => right, left, right, right, right
    expect(r.steps.slice(1).map((s) => s.maneuver)).toEqual(['TURN_RIGHT', 'TURN_LEFT', 'TURN_RIGHT', 'TURN_RIGHT', 'TURN_RIGHT']);
    expect(r.steps.at(-1)!.endAlongM).toBeCloseTo(r.distanceM, 3);
  });

  it('tracks distance to the next turn and remaining distance', () => {
    const r = demoLoop(centre); const e = new NavEngine(); e.start(r, 0);
    e.update(fixAt(r, 100));
    const s = e.snapshot;
    expect(s.status).toBe('navigating');
    expect(s.stepIndex).toBe(0);
    expect(s.distanceToTurnM).toBeCloseTo(r.steps[0].endAlongM - 100, 0);
    expect(s.nextManeuver).toBe(r.steps[1].maneuver);
    expect(s.remainingDistanceM).toBeCloseTo(r.distanceM - 100, 0);
    // advance past the first corner
    e.update(fixAt(r, r.steps[0].endAlongM + 50));
    expect(e.snapshot.stepIndex).toBe(1);
    expect(e.snapshot.nextManeuver).toBe(r.steps[2].maneuver);
  });

  it('speaks each cue once per band', () => {
    const r = demoLoop(centre); const e = new NavEngine(); const said: string[] = [];
    e.subscribe((_, ev) => { if (ev?.type === 'announce') said.push(ev.text); });
    e.start(r, 0);
    const end = r.steps[0].endAlongM;
    for (const d of [end - 500, end - 390, end - 380, end - 140, end - 130, end - 20, end - 10]) e.update(fixAt(r, d));
    const cues = said.slice(1); // first is the start announcement
    expect(cues).toHaveLength(3);
    expect(cues[0]).toMatch(/^In \d+ metres/);
    expect(cues[2]).not.toMatch(/^In /);
  });

  it('requests a reroute only after several consecutive off-route fixes', () => {
    const r = demoLoop(centre); const e = new NavEngine(); const evs: EngineEvent[] = [];
    e.subscribe((_, ev) => ev && evs.push(ev)); e.start(r, 0);
    const off = (d: number): Fix => ({ ...fixAt(r, d), speed: 8, pos: destination(pointAtDistance(r.path, r.cum, d), 90, 150) });
    e.update({ ...fixAt(r, 190), speed: 8 }); // rider is on the route first
    e.update(off(200)); e.update(off(210));
    expect(evs.some((x) => x.type === 'reroute')).toBe(false);
    e.update(off(220));
    expect(evs.filter((x) => x.type === 'reroute')).toHaveLength(1);
    expect(e.snapshot.status).toBe('rerouting');
    // a good fix in between resets the counter
    const e2 = new NavEngine(); const evs2: EngineEvent[] = []; e2.subscribe((_, ev) => ev && evs2.push(ev)); e2.start(r, 0);
    e2.update({ ...fixAt(r, 190), speed: 8 });
    e2.update(off(200)); e2.update(off(210)); e2.update(fixAt(r, 220)); e2.update(off(230)); e2.update(off(240));
    expect(evs2.some((x) => x.type === 'reroute')).toBe(false);
  });

  it('starting away from the road points to the route instead of rerouting, and never loops', () => {
    const r = demoLoop(centre); const e = new NavEngine(); const evs: EngineEvent[] = [];
    e.subscribe((_, ev) => ev && evs.push(ev)); e.start(r, 0);
    const home = destination(r.path[0], 90, 120); // parked 120 m east of the road
    for (let k = 0; k < 6; k++) e.update({ pos: home, speed: 0, heading: 270, accuracy: 5, t: k * 2000 });
    expect(evs.some((x) => x.type === 'reroute')).toBe(false);
    expect(e.snapshot.status).toBe('navigating');
    expect(e.snapshot.nextInstruction).toMatch(/^Head to/);
    expect(e.snapshot.nextManeuver).toBe('STRAIGHT'); // facing west, the road is straight ahead
  });

  it('ignores poor-accuracy fixes and detects arrival', () => {
    const r = demoLoop(centre); const e = new NavEngine(); e.start(r, 0);
    e.update({ ...fixAt(r, 500), accuracy: 500 });
    expect(e.snapshot.traveledM).toBe(0);
    let arrived = false; e.subscribe((_, ev) => { if (ev?.type === 'arrived') arrived = true; });
    e.update(fixAt(r, r.distanceM - 5));
    expect(arrived).toBe(true);
    expect(e.snapshot.status).toBe('arrived');
  });

  it('exposes a compact dashboard payload', () => {
    const r = demoLoop(centre); const e = new NavEngine(); e.start(r, 1000);
    e.update(fixAt(r, 50, 1000));
    const p = e.toDashPayload();
    expect(p.kind).toBe('turn');
    expect(p.maneuver).toBe(r.steps[1].maneuver);
    expect(Number.isInteger(p.distanceToTurnM)).toBe(true);
  });
});
