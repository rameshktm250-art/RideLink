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

export function RouteCard({ r, i, selected, badges, open, units, onSelect, onToggle, tag }: {
  r: Route; i: number; selected: boolean; badges: string[]; open: boolean; units: Units; onSelect: () => void; onToggle: () => void;
  /** right-hand label: "Fastest" or "+2 min" */
  tag?: { text: string; tone: 'good' | 'warn' };
}) {
  const t = r.trafficDurationS ?? r.durationS;
  const delay = r.trafficDurationS ? r.trafficDurationS - r.durationS : 0;
  const segs = trafficSegments(r);
  const trafficWord = r.trafficDurationS == null ? '' : delay > 600 ? 'Heavy traffic' : delay > 180 ? 'More traffic' : 'Less traffic';
  const line = [formatDistance(r.distanceM, units), r.roads?.length ? `via ${r.roads.slice(0, 2).join(', ')}` : r.summary, trafficWord].filter(Boolean).join(' · ');
  return (
    <div className={`rcard press rise ${selected ? 'sel' : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
      <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => (selected ? onToggle() : onSelect())} aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <div className="rcard-time">{formatDuration(t)}</div>
          <div className="truncate text-[12.5px] text-muted">{line}</div>
        </div>
        {tag && <span className={`shrink-0 text-[13px] font-extrabold ${tag.tone === 'good' ? 'text-green-500' : 'text-amber-500'}`}>{tag.text}</span>}
      </button>
      <Expand open={open}>
        <div className="border-t border-line px-4 pb-1 pt-2 text-xs text-muted">Arrive {formatClock(new Date(Date.now() + t * 1000))}</div>
        <div className="flex flex-wrap gap-1.5 px-4 pt-1.5">
          {badges.map((b) => <span key={b} className="badge bg-accent text-accentfg">{b}</span>)}
          {(r.travelMode === 'TWO_WHEELER' || r.travelMode === 'OSM_MOTORCYCLE') && <span className="badge bg-green-950 text-green-300"><Icon name="bike" size={12} /> Motorcycle</span>}
          {r.travelMode === 'DRIVE' && <span className="badge bg-zinc-800 text-zinc-300">Car routing</span>}
          {r.travelMode !== 'DEMO' && !r.bikeIssue && <span className="badge bg-sky-950 text-sky-300"><Icon name="shield" size={12} /> No expressways</span>}
          {r.travelMode === 'DEMO' && <span className="badge bg-zinc-800 text-zinc-300">Demo route</span>}
        </div>
        {segs.length > 0 && (
          <div className="relative mx-4 mt-2 h-1.5 overflow-hidden rounded-full bg-green-600/70" aria-label="Traffic along the route">
            {segs.filter((x) => x.speed !== 'NORMAL').map((x, k) => <span key={k} className="absolute inset-y-0" style={{ left: `${x.from * 100}%`, width: `${Math.max(1, (x.to - x.from) * 100)}%`, background: SPEED_COLOUR[x.speed] }} />)}
          </div>
        )}
        {r.warnings[0] && <div className="px-4 pt-2 text-xs text-amber-400">{r.warnings[0]}</div>}
        <ol className="space-y-1 px-3 pb-3 pt-2">
          {r.steps.map((st, k) => (
            <li key={k} className="flex items-center gap-3 rounded-xl px-1 py-2">
              <ManeuverIcon m={st.maneuver} size={30} className="shrink-0 text-accent" />
              <div className="min-w-0 flex-1 text-sm leading-snug">{st.instruction}</div>
              <div className="shrink-0 text-xs text-muted">{st.distanceM > 0 ? formatDistance(st.distanceM, units) : ''}</div>
            </li>
          ))}
        </ol>
      </Expand>
    </div>
  );
}
