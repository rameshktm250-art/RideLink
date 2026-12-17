/**
 * Route preview glow (both maps): the route first lights up from start to end, then a bright comet keeps
 * running along it from start to end. Shared timing so the free map and Google map look the same.
 */
export const DRAW_MS = 850;
export const SWEEP_MS = 1500;
export const REST_MS = 900;

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Where the glow is at `ms` after the route appeared. draw: lit from 0 to t. comet: head at t (t < 0 = resting). */
export function glowAt(ms: number): { draw: boolean; t: number } {
  if (ms < DRAW_MS) return { draw: true, t: easeOut(ms / DRAW_MS) };
  const c = (ms - DRAW_MS) % (SWEEP_MS + REST_MS);
  if (c >= SWEEP_MS) return { draw: false, t: -1 };
  return { draw: false, t: easeInOut(c / SWEEP_MS) };
}

const CLEAR = 'rgba(255,106,0,0)';
const HEAD = 'rgba(255,240,222,1)';
const BODY = 'rgba(255,150,60,0.55)';

/** MapLibre line-gradient expression for the current glow state. Stops are kept strictly increasing. */
export function glowGradient(g: { draw: boolean; t: number }, tail = 0.2): any {
  const stops: [number, string][] = [];
  const add = (p: number, c: string) => {
    p = Math.min(1, Math.max(0, p));
    if (stops.length && p <= stops[stops.length - 1][0]) { if (p === 1 && stops[stops.length - 1][0] === 1) return; p = stops[stops.length - 1][0] + 1e-4; if (p > 1) return; }
    stops.push([p, c]);
  };
  if (g.t < 0) { add(0, CLEAR); add(1, CLEAR); }
  else if (g.draw) { add(0, BODY); add(g.t, HEAD); add(g.t + 0.003, CLEAR); add(1, CLEAR); }
  else { add(0, CLEAR); add(g.t - tail, CLEAR); add(g.t, HEAD); add(g.t + 0.003, CLEAR); add(1, CLEAR); }
  if (stops[0][0] !== 0) stops.unshift([0, CLEAR]);
  if (stops[stops.length - 1][0] !== 1) stops.push([1, CLEAR]);
  return ['interpolate', ['linear'], ['line-progress'], ...stops.flat()];
}

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
