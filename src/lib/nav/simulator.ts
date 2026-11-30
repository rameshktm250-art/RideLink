import type { LatLng } from '../geo';
import { destination, bearing, pointAtDistance } from '../geo';
import type { Route } from './types';
import type { Fix } from './engine';

export interface SimOptions {
  /** simulated ground speed, km/h */
  speedKmh: number;
  /** how often a fix is produced, ms of *simulated* time */
  tickMs: number;
  /** run faster than real time (e.g. 8 = eight times faster) */
  timeScale: number;
}

/** Generates GPS-like fixes that ride along a route; can be knocked off-route to test rerouting. */
export class RouteSimulator {
  private d = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private offsetM = 0;
  private simTime: number;
  paused = false;

  constructor(
    private route: Route,
    private onFix: (fix: Fix) => void,
    public opts: SimOptions = { speedKmh: 40, tickMs: 1000, timeScale: 6 },
    startTime = Date.now(),
  ) {
    this.simTime = startTime;
  }

  get progressM() { return this.d; }

  setRoute(route: Route, startAt: LatLng | null) {
    this.route = route;
    this.d = 0;
    this.offsetM = 0;
    if (startAt) this.onFix(this.fixAt(0));
  }

  /** Move sideways off the road by `m` metres to trigger off-route detection. */
  nudgeOffRoute(m = 180) { this.offsetM = m; }
  returnToRoute() { this.offsetM = 0; }
  jumpTo(distanceM: number) { this.d = Math.max(0, Math.min(this.route.distanceM, distanceM)); }

  private fixAt(d: number): Fix {
    const r = this.route;
    let p = pointAtDistance(r.path, r.cum, d);
    const ahead = pointAtDistance(r.path, r.cum, Math.min(r.distanceM, d + 5));
    const hdg = bearing(p, ahead);
    if (this.offsetM) p = destination(p, (hdg + 90) % 360, this.offsetM);
    return { pos: p, speed: this.opts.speedKmh / 3.6, heading: hdg, accuracy: 5, t: this.simTime };
  }

  start() {
    this.stop();
    this.timer = setInterval(() => {
      if (this.paused) return;
      const stepM = (this.opts.speedKmh / 3.6) * (this.opts.tickMs / 1000);
      this.d = Math.min(this.route.distanceM, this.d + stepM);
      this.simTime += this.opts.tickMs;
      this.onFix(this.fixAt(this.d));
      if (this.d >= this.route.distanceM) this.stop();
    }, this.opts.tickMs / Math.max(1, this.opts.timeScale));
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
