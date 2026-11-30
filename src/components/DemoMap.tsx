import { useMemo } from 'react';
import type { LatLng } from '../lib/geo';
import type { Route } from '../lib/nav/types';

/** Tile-less SVG stand-in so the app (and the simulator) is fully usable without a Google key. */
export function DemoMap({ routes, selected, position, dest, onPick, follow }: {
  routes: Route[]; selected: number; position: LatLng | null; dest: LatLng | null; onPick?: (i: number) => void; follow?: boolean;
}) {
  const pts = useMemo(() => {
    const all: LatLng[] = routes.flatMap((r) => r.path);
    if (position) all.push(position);
    if (dest) all.push(dest);
    return all;
  }, [routes, position, dest]);
  const W = 400, H = 600, pad = 40;
  const b = pts.length ? {
    minLat: Math.min(...pts.map((p) => p.lat)), maxLat: Math.max(...pts.map((p) => p.lat)),
    minLng: Math.min(...pts.map((p) => p.lng)), maxLng: Math.max(...pts.map((p) => p.lng)),
  } : { minLat: 6.02, maxLat: 6.04, minLng: 80.21, maxLng: 80.23 };
  const cLat = (b.minLat + b.maxLat) / 2;
  const k = Math.cos((cLat * Math.PI) / 180);
  const w = Math.max((b.maxLng - b.minLng) * k, 1e-4), h = Math.max(b.maxLat - b.minLat, 1e-4);
  const s = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
  const X = (p: LatLng) => W / 2 + ((p.lng - (b.minLng + b.maxLng) / 2) * k) * s;
  const Y = (p: LatLng) => H / 2 - (p.lat - cLat) * s;
  const path = (r: Route) => r.path.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(1)} ${Y(p).toFixed(1)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full bg-[#10131a]" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Offline demo map">
      <defs><pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#1a1f2b" strokeWidth="1" /></pattern></defs>
      <rect width={W} height={H} fill="url(#g)" />
      {routes.map((r, i) => i !== selected && (
        <path key={r.id} d={path(r)} fill="none" stroke="#5b6270" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" onClick={() => onPick?.(i)} />
      ))}
      {routes[selected] && <path d={path(routes[selected])} fill="none" stroke="#ff6a00" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />}
      {dest && <g transform={`translate(${X(dest)} ${Y(dest)})`}><circle r="10" fill="#22c55e" /><circle r="4" fill="#fff" /></g>}
      {position && <g transform={`translate(${X(position)} ${Y(position)})`}><circle r="14" fill="#ff6a00" opacity=".25" /><circle r="7" fill="#ff6a00" stroke="#fff" strokeWidth="2" /></g>}
      <text x="10" y={H - 10} fill="#566" fontSize="11">Offline demo map — add a Google Maps key for real maps{follow ? '' : ''}</text>
    </svg>
  );
}
