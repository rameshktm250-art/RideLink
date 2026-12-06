import type { LatLng } from '../geo';
import { bearing, haversine, projectOnPath } from '../geo';
import type { DashPayload, Maneuver, NavSnapshot, Route } from './types';
import { EMPTY_SNAPSHOT } from './types';

export interface EngineOptions {
  /** metres off the polyline before we consider the rider off-route */
  offRouteThresholdM?: number;
  /** consecutive off-route fixes needed (filters GPS noise) */
  offRouteFixes?: number;
  /** distance to destination counted as "arrived" */
  arriveRadiusM?: number;
  /** ignore fixes with accuracy worse than this */
  maxAccuracyM?: number;
}

export interface Fix {
  pos: LatLng;
  /** m/s, optional */
  speed?: number | null;
  heading?: number | null;
  accuracy?: number | null;
  t: number;
}

export type EngineEvent =
  | { type: 'announce'; text: string }
  | { type: 'reroute'; from: LatLng }
  | { type: 'arrived' };

/**
 * Pure, deterministic turn-by-turn engine. It knows nothing about GPS, Google or Bluetooth:
 * feed it fixes (real or simulated) and read snapshots. That keeps it unit-testable and lets
 * the same code drive the phone UI, the voice prompts and any dashboard adapter.
 */
export class NavEngine {
  private route: Route | null = null;
  private snap: NavSnapshot = { ...EMPTY_SNAPSHOT };
  private offCount = 0;
  private lastAlong = 0;
  private spoken = new Set<string>();
  private opts: Required<EngineOptions>;
  private listeners = new Set<(s: NavSnapshot, ev?: EngineEvent) => void>();

  constructor(opts: EngineOptions = {}) {
    this.opts = {
      offRouteThresholdM: 45,
      offRouteFixes: 3,
      arriveRadiusM: 25,
      maxAccuracyM: 80,
      ...opts,
    };
  }

  subscribe(fn: (s: NavSnapshot, ev?: EngineEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(ev?: EngineEvent) {
    this.listeners.forEach((l) => l(this.snap, ev));
  }

  get snapshot() { return this.snap; }
  get currentRoute() { return this.route; }

  /** the actual destination pin (may be off the road where the route ends) */
  private target: { location: LatLng; name: string } | null = null;
  private approachSpoken = false;
  /** has the rider reached the route yet? (they may start in a house, car park or side lane) */
  private joined = false;
  private startOff: number | null = null;
  private lastRerouteT = -Infinity;

  start(route: Route, nowMs = Date.now(), announce = true, target?: { location: LatLng; name: string } | null) {
    this.route = route;
    if (target !== undefined) this.target = target;
    if (announce) this.approachSpoken = false;
    this.joined = false; this.startOff = null;
    this.offCount = 0;
    this.lastAlong = 0;
    this.spoken.clear();
    const first = route.steps[0];
    this.snap = {
      ...EMPTY_SNAPSHOT,
      status: 'navigating',
      position: route.path[0],
      snapped: route.path[0],
      stepIndex: 0,
      nextManeuver: route.steps[1]?.maneuver ?? 'ARRIVE',
      nextInstruction: route.steps[1]?.instruction ?? 'Arrive at destination',
      nextRoad: route.steps[1]?.roadName ?? '',
      distanceToTurnM: first?.endAlongM ?? route.distanceM,
      remainingDistanceM: route.distanceM,
      remainingDurationS: route.trafficDurationS ?? route.durationS,
      etaMs: nowMs + (route.trafficDurationS ?? route.durationS) * 1000,
    };
    this.emit(announce ? { type: 'announce', text: first ? `Starting navigation. ${first.instruction}` : 'Starting navigation' } : undefined);
  }

  /** Swap in a freshly computed route after a reroute, keeping listeners. */
  replaceRoute(route: Route, nowMs = Date.now()) {
    this.start(route, nowMs, false); // keeps the same target pin
  }

  /** Arrow for the last metres: where is the pin relative to the way the rider is heading? */
  private pinGuidance(pos: LatLng, heading: number | null): { maneuver: Maneuver; side: string; dist: number } {
    const pin = this.target!.location;
    const dist = haversine(pos, pin);
    const path = this.route!.path;
    const h = heading ?? (path.length > 1 ? bearing(path[Math.max(0, path.length - 2)], path[path.length - 1]) : 0);
    const rel = ((bearing(pos, pin) - h + 540) % 360) - 180; // −180…180, negative = left
    const a = Math.abs(rel), L = rel < 0;
    const maneuver: Maneuver = a < 25 ? 'STRAIGHT' : a < 60 ? (L ? 'TURN_SLIGHT_LEFT' : 'TURN_SLIGHT_RIGHT') : a < 120 ? (L ? 'TURN_LEFT' : 'TURN_RIGHT') : a < 160 ? (L ? 'TURN_SHARP_LEFT' : 'TURN_SHARP_RIGHT') : (L ? 'UTURN_LEFT' : 'UTURN_RIGHT');
    const side = a < 25 ? 'ahead' : a > 150 ? 'behind you' : L ? 'on your left' : 'on your right';
    return { maneuver, side, dist };
  }

  stop() {
    this.route = null;
    this.snap = { ...EMPTY_SNAPSHOT };
    this.emit();
  }

  update(fix: Fix) {
    const route = this.route;
    if (!route || this.snap.status === 'arrived') return;
    if (this.snap.status === 'approach' && this.target) {
      if (fix.accuracy != null && fix.accuracy > this.opts.maxAccuracyM) return;
      return this.approach(fix, fix.speed != null && fix.speed >= 0 ? fix.speed * 3.6 : this.snap.speedKmh);
    }
    if (fix.accuracy != null && fix.accuracy > this.opts.maxAccuracyM) return;

    const total = route.distanceM || route.cum[route.cum.length - 1];
    // Search near previous progress only: avoids snapping to a distant part of a looping route.
    let proj = projectOnPath(route.path, route.cum, fix.pos, this.lastAlong, 600);
    if (proj.offRoute > this.opts.offRouteThresholdM) {
      // After a GPS gap (tunnel, screen-off throttling, backgrounded tab) the rider can be far ahead of the
      // last fix. Before calling that "off route", look at the whole route once.
      const whole = projectOnPath(route.path, route.cum, fix.pos);
      if (whole.offRoute <= this.opts.offRouteThresholdM) proj = whole;
    }
    const speedKmh = fix.speed != null && fix.speed >= 0 ? fix.speed * 3.6 : this.snap.speedKmh;

    if (proj.offRoute > this.opts.offRouteThresholdM && this.target && haversine(fix.pos, this.target.location) < 150) {
      // leaving the road to reach the destination itself (car park, lane, shop entrance): guide, don't reroute
      return this.approach(fix, speedKmh);
    }
    if (!this.joined) {
      if (proj.offRoute <= this.opts.offRouteThresholdM) this.joined = true;
      else {
        this.startOff ??= proj.offRoute;
        // not on the road yet (starting from home, a car park…): point to the route instead of rerouting,
        // unless the rider is clearly heading away from it
        if (proj.offRoute < Math.max(400, this.startOff + 250)) {
          const h = fix.heading ?? this.snap.headingDeg;
          const rel = h == null ? 0 : ((bearing(fix.pos, proj.point) - h + 540) % 360) - 180;
          const a = Math.abs(rel), L = rel < 0;
          const m: Maneuver = a < 25 ? 'STRAIGHT' : a < 70 ? (L ? 'TURN_SLIGHT_LEFT' : 'TURN_SLIGHT_RIGHT') : a < 150 ? (L ? 'TURN_LEFT' : 'TURN_RIGHT') : (L ? 'UTURN_LEFT' : 'UTURN_RIGHT');
          const road = route.steps[0]?.roadName || 'the route';
          this.snap = { ...this.snap, status: 'navigating', position: fix.pos, speedKmh, headingDeg: h, offRouteM: proj.offRoute,
            nextManeuver: m, nextInstruction: `Head to ${road}`, nextRoad: road, distanceToTurnM: proj.offRoute };
          this.emit();
          return;
        }
        this.joined = true; // gone the wrong way: fall through to normal off-route handling
      }
    }
    if (proj.offRoute > this.opts.offRouteThresholdM) {
      this.offCount++;
      // reroute only when actually riding, and not more often than every 20 s (prevents a stuck "Rerouting" loop)
      if (this.offCount >= this.opts.offRouteFixes && this.snap.status !== 'rerouting' && speedKmh > 4 && fix.t - this.lastRerouteT > 20000) {
        this.lastRerouteT = fix.t;
        this.snap = { ...this.snap, status: 'rerouting', position: fix.pos, offRouteM: proj.offRoute, speedKmh };
        this.emit({ type: 'reroute', from: fix.pos });
        return;
      }
      this.snap = { ...this.snap, position: fix.pos, offRouteM: proj.offRoute, speedKmh };
      this.emit();
      return;
    }
    this.offCount = 0;
    // Progress never goes backwards by more than GPS jitter.
    const along = Math.max(proj.along, this.lastAlong - 15);
    this.lastAlong = Math.max(this.lastAlong, along);

    // Current step = first step whose end is ahead of us.
    let idx = route.steps.findIndex((s) => s.endAlongM > along + 1);
    if (idx < 0) idx = route.steps.length - 1;
    const step = route.steps[idx];
    const upcoming = route.steps[idx + 1];
    const distanceToTurn = Math.max(0, step.endAlongM - along);
    const remaining = Math.max(0, total - along);
    const avgSpeed = route.distanceM / Math.max(1, route.trafficDurationS ?? route.durationS);
    const remainingS = remaining / avgSpeed;

    this.snap = {
      status: 'navigating',
      position: fix.pos,
      snapped: proj.point,
      speedKmh,
      headingDeg: fix.heading ?? this.snap.headingDeg,
      stepIndex: idx,
      nextManeuver: upcoming?.maneuver ?? 'STRAIGHT',
      nextInstruction: upcoming?.instruction ?? `Continue to ${this.target?.name ?? 'your destination'}`,
      nextRoad: upcoming?.roadName ?? (this.target?.name ?? ''),
      distanceToTurnM: distanceToTurn,
      remainingDistanceM: remaining,
      remainingDurationS: remainingS,
      etaMs: fix.t + remainingS * 1000,
      offRouteM: proj.offRoute,
      traveledM: along,
    };

    const dest = route.path[route.path.length - 1];
    if (!this.target) {
      if (remaining < this.opts.arriveRadiusM || haversine(fix.pos, dest) < this.opts.arriveRadiusM) return this.arrive(total);
    } else {
      const toPin = haversine(fix.pos, this.target.location);
      if (toPin < 15 || (toPin < 35 && speedKmh < 3)) return this.arrive(total);
      // on the last stretch: point at the pin for the final 80 m; past the end of the road route: approach mode
      if (!upcoming && (remaining < this.opts.arriveRadiusM || toPin < 80)) return this.approach(fix, speedKmh);
    }

    this.emit(this.voiceCue(idx, distanceToTurn, upcoming?.instruction));
  }

  private arrive(total: number) {
    this.snap = { ...this.snap, status: 'arrived', nextManeuver: 'ARRIVE', nextInstruction: 'You have arrived', remainingDistanceM: 0, remainingDurationS: 0, distanceToTurnM: 0, traveledM: total };
    this.emit({ type: 'announce', text: 'You have arrived at your destination' });
    this.emit({ type: 'arrived' });
  }

  private approach(fix: Fix, speedKmh: number) {
    const heading = fix.heading ?? this.snap.headingDeg;
    const g = this.pinGuidance(fix.pos, heading);
    const name = this.target!.name || 'Destination';
    this.snap = {
      ...this.snap, status: 'approach', position: fix.pos, speedKmh, headingDeg: heading,
      nextManeuver: g.maneuver, nextInstruction: `${name} ${g.side}`, nextRoad: name,
      distanceToTurnM: g.dist, remainingDistanceM: g.dist, remainingDurationS: Math.max(10, g.dist / 4), etaMs: fix.t + Math.max(10, g.dist / 4) * 1000,
    };
    if (g.dist < 15 || (g.dist < 35 && speedKmh < 3)) return this.arrive(this.route!.distanceM);
    let ev: EngineEvent | undefined;
    if (!this.approachSpoken) { this.approachSpoken = true; ev = { type: 'announce', text: `${name} is ${Math.round(g.dist / 10) * 10} metres ${g.side}` }; }
    this.emit(ev);
  }

  /** Voice prompts at ~400 m / 150 m / now, once per step per band. */
  private voiceCue(idx: number, dist: number, instruction?: string): EngineEvent | undefined {
    if (!instruction) return undefined;
    // nearest band first, so a rider who is already close gets the closest cue rather than a stale far one
    const bands: [number, string][] = [[30, 'now'], [150, 'near'], [400, 'far']];
    for (const [limit, tag] of bands) {
      if (dist <= limit) {
        const key = `${idx}:${tag}`;
        if (this.spoken.has(key)) return undefined;
        // mark every farther band as spoken too, so we don't replay if the first fix is already close
        bands.forEach(([l, t]) => { if (l >= limit) this.spoken.add(`${idx}:${t}`); });
        // (the band we matched and every farther one are now spent)
        const when = tag === 'now' ? '' : `In ${dist > 200 ? Math.round(dist / 50) * 50 : Math.round(dist / 10) * 10} metres, `;
        return { type: 'announce', text: when + (tag === 'now' ? instruction : lowerFirst(instruction)) };
      }
    }
    return undefined;
  }

  toDashPayload(): DashPayload {
    const s = this.snap;
    return {
      kind: s.status === 'arrived' ? 'arrived' : s.status === 'rerouting' ? 'rerouting' : s.status === 'navigating' || s.status === 'approach' ? 'turn' : 'idle',
      maneuver: s.nextManeuver,
      distanceToTurnM: Math.round(s.distanceToTurnM),
      roadName: s.nextRoad,
      etaMs: s.etaMs,
      remainingDistanceM: Math.round(s.remainingDistanceM),
      remainingDurationS: Math.round(s.remainingDurationS),
      speedKmh: Math.round(s.speedKmh),
    };
  }
}

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
