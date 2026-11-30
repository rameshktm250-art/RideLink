import type { Route } from '../../lib/nav/types';
import { formatClock, formatDistance, formatDuration, type Units } from '../../lib/format';
import { ManeuverIcon } from '../ManeuverIcon';
import { Icon } from '../Icon';
import { Expand } from '../Sheet';

const SPEED_COLOUR = { NORMAL: '#22c55e', SLOW: '#f59e0b', TRAFFIC_JAM: '#ef4444' } as const;

/** Share of the route's length in each traffic state, as bar segments. */
export function trafficSegments(r: Route) {
  if (!r.traffic?.length || r.cum.length < 2) return [];
  const total = r.cum[r.cum.length - 1] || 1;
  return r.traffic.map((t) => ({ speed: t.speed, from: (r.cum[t.start] ?? 0) / total, to: (r.cum[Math.min(t.end, r.cum.length - 1)] ?? total) / total }));
}

export function RouteCard({ r, i, selected, badges, open, units, onSelect, onToggle }: {
  r: Route; i: number; selected: boolean; badges: string[]; open: boolean; units: Units; onSelect: () => void; onToggle: () => void;
}) {
  const t = r.trafficDurationS ?? r.durationS;
  const delay = r.trafficDurationS ? r.trafficDurationS - r.durationS : 0;
  const segs = trafficSegments(r);
  const tone = delay > 600 ? 'text-red-400' : delay > 180 ? 'text-amber-400' : 'text-green-400';
  return (
    <div className={`press rise overflow-hidden rounded-3xl border ${selected ? 'border-accent bg-accent/10 glow' : 'border-line bg-panel2/60'}`} style={{ animationDelay: `${i * 70}ms` }}>
      <button className="w-full p-4 text-left" onClick={() => (selected ? onToggle() : onSelect())} aria-expanded={open}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className={`display text-3xl leading-none ${selected ? 'text-accent' : ''}`}>{formatDuration(t)}</span>
              <span className="text-sm text-muted">{formatDistance(r.distanceM, units)}</span>
            </div>
            <div className="mt-1 truncate text-sm">{r.roads?.length ? `via ${r.roads.join(', ')}` : r.summary}</div>
            <div className="mt-0.5 text-xs text-muted">Arrive {formatClock(new Date(Date.now() + t * 1000))}{r.trafficDurationS != null && <span className={`ml-2 ${tone}`}>{delay > 60 ? `+${formatDuration(delay)} traffic` : 'Traffic is light'}</span>}</div>
          </div>
          <Icon name={open ? 'chevronUp' : 'chevronDown'} className={`mt-1 shrink-0 transition-transform ${selected ? 'text-accent' : 'text-muted'}`} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {badges.map((b) => <span key={b} className="badge bg-accent text-accentfg">{b}</span>)}
          {r.travelMode === 'TWO_WHEELER' && <span className="badge bg-green-950 text-green-300"><Icon name="bike" size={12} /> Motorcycle</span>}
          {r.travelMode === 'OSM_MOTORCYCLE' && <span className="badge bg-green-950 text-green-300"><Icon name="bike" size={12} /> Motorcycle</span>}
          {r.travelMode === 'DRIVE' && <span className="badge bg-zinc-800 text-zinc-300">Car routing</span>}
          {r.travelMode !== 'DEMO' && !r.bikeIssue && <span className="badge bg-sky-950 text-sky-300"><Icon name="shield" size={12} /> No expressways</span>}
          {r.travelMode === 'DEMO' && <span className="badge bg-zinc-800 text-zinc-300">Demo route</span>}
        </div>
        {segs.length > 0 && (
          <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-green-600/70" aria-label="Traffic along the route">
            {segs.filter((s) => s.speed !== 'NORMAL').map((s, k) => <span key={k} className="absolute inset-y-0" style={{ left: `${s.from * 100}%`, width: `${Math.max(1, (s.to - s.from) * 100)}%`, background: SPEED_COLOUR[s.speed] }} />)}
          </div>
        )}
        {r.warnings[0] && <div className="mt-2 text-xs text-amber-400">{r.warnings[0]}</div>}
      </button>
      <Expand open={open}>
        <ol className="space-y-1 border-t border-line px-3 pb-3 pt-2">
          {r.steps.map((s, k) => (
            <li key={k} className="flex items-center gap-3 rounded-xl px-1 py-2">
              <ManeuverIcon m={s.maneuver} size={30} className="shrink-0 text-accent" />
              <div className="min-w-0 flex-1 text-sm leading-snug">{s.instruction}</div>
              <div className="shrink-0 text-xs text-muted">{s.distanceM > 0 ? formatDistance(s.distanceM, units) : ''}</div>
            </li>
          ))}
        </ol>
      </Expand>
    </div>
  );
}
