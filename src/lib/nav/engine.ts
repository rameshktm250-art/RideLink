import type { LatLng } from '../geo';
import { haversine, projectOnPath } from '../geo';
import type { DashPayload, NavSnapshot, Route } from './types';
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

  start(route: Route, nowMs = Date.now(), announce = true) {
    this.route = route;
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
    this.start(route, nowMs, false);
  }

  stop() {
    this.route = null;
    this.snap = { ...EMPTY_SNAPSHOT };
    this.emit();
  }

  update(fix: Fix) {
    const route = this.route;
    if (!route || this.snap.status === 'arrived') return;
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

    if (proj.offRoute > this.opts.offRouteThresholdM) {
      this.offCount++;
      if (this.offCount >= this.opts.offRouteFixes && this.snap.status !== 'rerouting') {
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
      nextManeuver: upcoming?.maneuver ?? 'ARRIVE',
      nextInstruction: upcoming?.instruction ?? 'Arrive at destination',
      nextRoad: upcoming?.roadName ?? '',
      distanceToTurnM: distanceToTurn,
      remainingDistanceM: remaining,
      remainingDurationS: remainingS,
      etaMs: fix.t + remainingS * 1000,
      offRouteM: proj.offRoute,
      traveledM: along,
    };

    const dest = route.path[route.path.length - 1];
    if (remaining < this.opts.arriveRadiusM || haversine(fix.pos, dest) < this.opts.arriveRadiusM) {
      this.snap = { ...this.snap, status: 'arrived', remainingDistanceM: 0, remainingDurationS: 0, distanceToTurnM: 0, traveledM: total };
      this.emit({ type: 'announce', text: 'You have arrived at your destination' });
      this.emit({ type: 'arrived' });
      return;
    }

    this.emit(this.voiceCue(idx, distanceToTurn, upcoming?.instruction));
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
      kind: s.status === 'arrived' ? 'arrived' : s.status === 'rerouting' ? 'rerouting' : s.status === 'navigating' ? 'turn' : 'idle',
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
