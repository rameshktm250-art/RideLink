import type { LatLng } from '../geo';
import { haversine } from '../geo';
import type { Route } from '../nav/types';
import { formatDuration } from '../format';

/** Where to put each route's time bubble: the spot farthest from the other routes, so bubbles never sit on top of each other. */
export function bubbleSpot(routes: Route[], i: number): LatLng | null {
  const r = routes[i]; if (!r || r.path.length < 2) return null;
  const sample = (x: Route, n: number) => { const out: LatLng[] = []; const step = Math.max(1, Math.floor(x.path.length / n)); for (let k = 0; k < x.path.length; k += step) out.push(x.path[k]); return out; };
  const mine = sample(r, 40).slice(4, -4);
  if (!mine.length) return r.path[Math.floor(r.path.length / 2)];
  const others = routes.filter((_, k) => k !== i).flatMap((x) => sample(x, 80));
  if (!others.length) return mine[Math.floor(mine.length * 0.45)];
  let best = mine[0], bestD = -1;
  for (const p of mine) { let d = Infinity; for (const q of others) d = Math.min(d, haversine(p, q)); if (d > bestD) { bestD = d; best = p; } }
  return best;
}

export function bubbleEl(routes: Route[], i: number, selected: number, onClick: () => void): HTMLElement {
  const t = (x: Route) => x.trafficDurationS ?? x.durationS;
  const fastest = routes.length > 1 && t(routes[i]) <= Math.min(...routes.map(t));
  const el = document.createElement('div');
  el.className = `route-bubble ${i === selected ? 'best' : ''}`;
  el.innerHTML = `${formatDuration(t(routes[i]))}${fastest && i === selected ? '<small>Best</small>' : ''}`;
  el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return el;
}
