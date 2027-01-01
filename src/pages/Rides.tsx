import { useMemo, useState } from 'react';
import { useCollection } from '../state/data';
import { useNav } from '../state/nav';
import type { Rider, Trip } from '../lib/data/types';
import { Page, PageHeader } from '../components/Header';
import { Icon } from '../components/Icon';
import { Expand } from '../components/Sheet';
import { formatDuration, formatClock } from '../lib/format';
import { shareText, shareFile } from '../lib/native/share';
import { tripToGpx, gpxFileName } from '../lib/gpx';
import { useSettings } from '../state/settings';
import { MapView } from '../components/MapView';
import { buildDay, placeStats, insights, type DayEntry } from '../lib/data/timeline';
import { cumulativeDistances } from '../lib/geo';
import type { Place, Route } from '../lib/nav/types';

type Tab = 'day' | 'trips' | 'places' | 'insights';
const trackRoute = (t: Trip): Route | null => {
  if (!t.track || t.track.length < 2) return null;
  const path = t.track.map((p) => ({ lat: p[0], lng: p[1] }));
  return { id: t.id, summary: t.destName, distanceM: t.distanceKm * 1000, durationS: t.durationS, path, steps: [], cum: cumulativeDistances(path), travelMode: 'DEMO', warnings: [] } as Route;
};
const hm = (t?: number) => (t ? formatClock(new Date(t)) : '');

const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const sameDay = (a: number, b: number) => dayKey(a) === dayKey(b);
const DAY_MS = 86400000;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Timeline: every ride by day, like a riding diary. */
export default function Rides() {
  const trips = useCollection<Trip>('trips');
  const riders = useCollection<Rider>('riders');
  const nav = useNav();
  const [showSims, setShowSims] = useState(false);
  const [riderF, setRiderF] = useState('');
  const all = trips.items.filter((t) => (showSims || !t.simulated) && (!riderF || t.riderId === riderF)).sort((a, b) => b.startedAt - a.startedAt);
  const [day, setDay] = useState<number>(() => startOfDay(Date.now()));
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('day');
  const st = useSettings();
  const entries = useMemo(() => buildDay(all.filter((t) => sameDay(t.startedAt, day))), [all, day]);
  const dayRoutes = useMemo(() => all.filter((t) => sameDay(t.startedAt, day)).sort((a, b) => a.startedAt - b.startedAt).map(trackRoute).filter(Boolean) as Route[], [all, day]);
  const visitPins: Place[] = entries.filter((e): e is Extract<DayEntry, { type: 'visit' }> => e.type === 'visit' && !!e.location).map((e, i) => ({ id: `v${i}`, name: e.name, address: '', location: e.location! }));
  const selIdx = open ? dayRoutes.findIndex((r) => r.id === open) : -1;

  // date strip: last 45 days, newest on the left
  const days = useMemo(() => Array.from({ length: 45 }, (_, i) => startOfDay(Date.now()) - i * DAY_MS), []);
  const has = useMemo(() => new Set(all.map((t) => dayKey(t.startedAt))), [all]);
  const list = all.filter((t) => sameDay(t.startedAt, day));
  const sum = (xs: Trip[]) => ({ km: xs.reduce((s, t) => s + t.distanceKm, 0), s: xs.reduce((s, t) => s + (t.movingS ?? t.durationS), 0), top: xs.reduce((m, t) => Math.max(m, t.maxSpeedKmh), 0) });
  const d = sum(list);
  const monthTrips = all.filter((t) => new Date(t.startedAt).getMonth() === new Date(day).getMonth() && new Date(t.startedAt).getFullYear() === new Date(day).getFullYear());
  const m = sum(monthTrips);

  return (
    <>
      <PageHeader title="Ride timeline" back />
      <Page>
        {/* record */}
        <section className={`card flex items-center gap-3 p-3 ${nav.recording ? 'shadow-[0_0_18px_rgba(239,68,68,.45)]' : ''}`}>
          <span className={`grid h-11 w-11 place-items-center rounded-full ${nav.recording ? 'bg-red-600 animate-pulse' : 'bg-accent'} text-black`}><Icon name={nav.recording ? 'clock' : 'play'} size={20} /></span>
          <div className="min-w-0 flex-1">
            <div className="font-extrabold uppercase">{nav.recording ? 'Recording ride…' : 'Record a ride'}</div>
            <div className="text-xs text-muted">{nav.recording ? `Started ${formatClock(new Date(nav.startedAt))} · top ${Math.round(nav.maxSpeed)} km/h` : 'Logs route, time and speed without navigation. Navigation rides are logged automatically.'}</div>
          </div>
          {nav.recording
            ? <button className="btn btn-danger press" onClick={() => nav.stopRecording(true)}>Stop</button>
            : <button className="btn btn-primary press" disabled={nav.mode === 'navigating'} onClick={() => nav.startRecording()}>Start</button>}
        </section>

        <div className="flex items-center justify-between gap-2 rounded-2xl bg-panel px-3 py-2.5 text-xs">
          <span><b className="uppercase">Auto-record</b> <span className="text-muted">{st.autoRecord ? 'starts when you ride over 15 km/h, stops after 5 min parked' : 'off. Use Start to record'}</span></span>
          <button role="switch" aria-checked={st.autoRecord} aria-label="Auto-record rides" onClick={() => { st.set('autoRecord', !st.autoRecord); setTimeout(() => useNav.getState().syncAutoRecord(), 0); }}
            className={`h-7 w-12 shrink-0 rounded-full p-1 transition-colors ${st.autoRecord ? 'bg-accent' : 'border border-line bg-panel'}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ${st.autoRecord ? 'translate-x-5' : ''}`} /></button>
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-[14px] bg-panel p-[3px]" role="tablist">
          {(['day', 'trips', 'places', 'insights'] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-[11px] py-2 text-xs font-semibold capitalize transition-all duration-300 ${tab === t ? 'bg-accent text-white shadow-[0_0_14px_rgba(255,106,0,.5)]' : 'text-muted'}`}>{t}</button>
          ))}
        </div>

        {tab === 'day' && <>
        {/* date strip */}
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4" role="tablist" aria-label="Pick a day">
          {days.map((t) => {
            const dt = new Date(t), sel = t === day;
            return (
              <button key={t} role="tab" aria-selected={sel} onClick={() => { setDay(t); setOpen(null); }}
                className={`press flex w-14 shrink-0 flex-col items-center rounded-[14px] py-1.5 transition-all duration-300 ${sel ? 'bg-[#2e1d10] text-[#ff8a3d] shadow-[0_0_14px_rgba(255,106,0,.45)]' : 'bg-panel'}`}>
                <span className="text-[10px] font-bold uppercase opacity-70">{dt.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                <span className="ktm-num text-xl leading-none">{dt.getDate()}</span>
                <span className={`mt-1 h-1.5 w-1.5 rounded-full ${has.has(dayKey(t)) ? 'bg-accent' : 'bg-transparent'}`} />
              </button>
            );
          })}
        </div>

        {/* day summary */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat l={sameDay(day, Date.now()) ? 'Today' : new Date(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} v={`${d.km.toFixed(1)}`} u="km" />
          <Stat l="Riding time" v={formatDuration(d.s)} u={`${list.length} ride${list.length === 1 ? '' : 's'}`} />
          <Stat l="Top speed" v={`${d.top}`} u="km/h" />
        </div>

        {/* the day on the map */}
        {dayRoutes.length > 0 && (
          <div className="relative h-64 overflow-hidden rounded-[22px]">
            <MapView routes={dayRoutes} selected={selIdx} onSelectRoute={(i) => setOpen(dayRoutes[i].id)} position={null} heading={null} destination={null} via={[]} pins={visitPins} following={false} bottomInset={0} />
          </div>
        )}

        {/* timeline */}
        <section className="relative space-y-3 pl-5">
          <span className="absolute bottom-2 left-[7px] top-2 w-0.5 bg-line" />
          {entries.length === 0 && <div className="py-6 text-sm text-muted">No rides on this day. Rides you navigate or record show up here.</div>}
          {entries.map((e, i) => {
            if (e.type === 'visit') return (
              <div key={`v${i}`} className="rise relative flex items-start gap-3 py-1" style={{ animationDelay: `${i * 40}ms` }}>
                <span className="absolute -left-5 top-2 grid h-4 w-4 place-items-center rounded-full border-2 border-bg bg-sky-500"><span className="h-1.5 w-1.5 rounded-full bg-white" /></span>
                <div className="min-w-0"><div className="truncate font-extrabold">{e.name || 'Stop'}</div>
                  <div className="text-xs text-muted">{e.start && e.end ? `${hm(e.start)} – ${hm(e.end)} · ${formatDuration((e.end - e.start) / 1000)}` : e.start ? `Since ${hm(e.start)}` : `Until ${hm(e.end)}`}</div></div>
              </div>
            );
            if (e.type === 'gap') return (
              <div key={`g${i}`} className="relative rounded-lg border border-dashed border-red-500/50 p-2 text-xs">
                <span className="absolute -left-5 top-2 grid h-4 w-4 place-items-center rounded-full border-2 border-bg bg-red-500 text-[9px] font-black text-white">?</span>
                <div className="font-extrabold text-red-400">Missing travel</div>
                <div className="text-muted">{e.km} km straight line · {hm(e.start)} – {hm(e.end)}. Auto-record was off or the phone stopped recording.</div>
              </div>
            );
            const t = e.trip;
            const isOpen = open === t.id;
            return (
              <article key={t.id} className="rise relative" style={{ animationDelay: `${i * 50}ms` }}>
                <span className={`absolute -left-5 top-4 h-4 w-4 rounded-full border-2 border-bg ${t.kind === 'free' ? 'bg-sky-400' : 'bg-accent'}`} />
                <div className={`card overflow-hidden ${isOpen ? 'glow' : ''}`}>
                  <button className="w-full p-3 text-left" onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-muted">{formatClock(new Date(t.startedAt))} – {formatClock(new Date(t.endedAt))}</span>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">{t.simulated ? 'Test ride' : t.kind === 'free' ? 'Recorded' : 'Navigation'}{t.riderName || riders.items.find((r) => r.id === t.riderId)?.name ? ` · ${t.riderName || riders.items.find((r) => r.id === t.riderId)?.name}` : ''}</span>
                    </div>
                    <div className="mt-0.5 truncate font-extrabold">{t.fromName ? `${t.fromName} → ` : ''}{t.destName}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                      <span><b className="text-fg">{t.distanceKm}</b> km</span><span><b className="text-fg">{formatDuration(t.movingS ?? t.durationS)}</b></span>
                      <span>avg <b className="text-fg">{t.avgSpeedKmh}</b></span><span>max <b className="text-accent">{t.maxSpeedKmh}</b> km/h</span>
                    </div>
                  </button>
                  <Expand open={isOpen}>
                    <div className="space-y-3 border-t border-line p-3">
                      {t.track && t.track.length > 1 ? (<><TrackMap track={t.track} /><SpeedGraph track={t.track} max={t.maxSpeedKmh} /></>) : <div className="text-xs text-muted">No GPS track saved for this ride (recorded before the timeline update).</div>}
                      <div className="grid grid-cols-4 gap-2">
                        <button className="qa press justify-center" disabled={!t.destLocation} onClick={() => { if (t.destLocation) { nav.plan({ id: `trip-${t.id}`, name: t.destName, address: '', location: t.destLocation }); location.hash = '#/'; } }}><Icon name="route" size={14} />Go again</button>
                        <button className="qa press justify-center" onClick={() => shareText(`${t.destName}: ${t.distanceKm} km in ${formatDuration(t.movingS ?? t.durationS)}, avg ${t.avgSpeedKmh} km/h, top ${t.maxSpeedKmh} km/h · ${new Date(t.startedAt).toLocaleString()}`)}><Icon name="share" size={14} />Share</button>
                        <button className="qa press justify-center" disabled={!t.track || t.track.length < 2} onClick={() => { const g = tripToGpx(t); if (g) void shareFile(gpxFileName(t), g, 'application/gpx+xml'); }}><Icon name="share" size={14} />GPX</button>
                        <button className="qa press justify-center" onClick={() => confirm('Delete this ride?') && trips.remove(t.id)}><Icon name="trash" size={14} />Delete</button>
                      </div>
                    </div>
                  </Expand>
                </div>
              </article>
            );
          })}
        </section>

        </>}

        {tab === 'trips' && <TripsTab trips={all} onOpen={(t) => { setDay(startOfDay(t.startedAt)); setOpen(t.id); setTab('day'); }} />}
        {tab === 'places' && <PlacesTab trips={all} onGo={(p) => { nav.plan(p); location.hash = '#/'; }} />}
        {tab === 'insights' && <InsightsTab trips={all} />}

        {tab === 'day' && <>
        {/* month */}
        <section className="card p-3">
          <div className="label">{new Date(day).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
          <div className="mt-1 grid grid-cols-4 gap-2 text-center">
            <Mini l="Rides" v={`${monthTrips.length}`} /><Mini l="km" v={m.km.toFixed(0)} /><Mini l="Time" v={formatDuration(m.s)} /><Mini l="Top" v={`${m.top}`} />
          </div>
        </section>

        </>}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {riders.items.length > 1 && (
            <select className="input !w-auto !py-1 text-xs" value={riderF} onChange={(e) => setRiderF(e.target.value)} aria-label="Filter by rider">
              <option value="">All riders</option>{riders.items.map((r) => <option key={r.id} value={r.id}>{r.name || 'Rider'}</option>)}
            </select>
          )}
          <label className="flex items-center gap-1.5 text-muted"><input type="checkbox" checked={showSims} onChange={(e) => setShowSims(e.target.checked)} /> Show test rides</label>
        </div>
      </Page>
    </>
  );
}

const Stat = ({ l, v, u }: { l: string; v: string; u: string }) => (
  <div className="card ktm-cut p-2.5"><div className="label">{l}</div><div className="ktm-num text-2xl leading-tight">{v}</div><div className="text-[11px] text-muted">{u}</div></div>
);
const Mini = ({ l, v }: { l: string; v: string }) => <div><div className="text-[10px] font-bold uppercase text-muted">{l}</div><div className="ktm-num text-lg">{v}</div></div>;

const speedColour = (k: number) => (k >= 70 ? '#ef4444' : k >= 45 ? '#ff6600' : k >= 20 ? '#fbbf24' : '#7dd3fc');

/** Route drawn from the saved GPS track, coloured by speed. No map tiles needed (works offline). */
export function TrackMap({ track }: { track: [number, number, number, number][] }) {
  const W = 320, H = 180, P = 12;
  const lats = track.map((p) => p[0]), lngs = track.map((p) => p[1]);
  const midLat = ((Math.min(...lats) + Math.max(...lats)) / 2) * (Math.PI / 180);
  const xs = lngs.map((l) => l * Math.cos(midLat)), ys = lats;
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const k = Math.min((W - 2 * P) / Math.max(1e-6, maxX - minX), (H - 2 * P) / Math.max(1e-6, maxY - minY));
  const ox = (W - (maxX - minX) * k) / 2, oy = (H - (maxY - minY) * k) / 2;
  const pt = (i: number) => [ox + (xs[i] - minX) * k, H - (oy + (ys[i] - minY) * k)] as const;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-lg bg-panel2" role="img" aria-label="Route of this ride, coloured by speed">
      {track.slice(1).map((p, i) => { const [x1, y1] = pt(i), [x2, y2] = pt(i + 1); return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={speedColour(p[3])} strokeWidth="3.5" strokeLinecap="round" />; })}
      {(() => { const [x, y] = pt(0); return <circle cx={x} cy={y} r="5" fill="#22c55e" stroke="#000" strokeWidth="1.5" />; })()}
      {(() => { const [x, y] = pt(track.length - 1); return <rect x={x - 5} y={y - 5} width="10" height="10" fill="#fff" stroke="#000" strokeWidth="1.5" />; })()}
    </svg>
  );
}

export function SpeedGraph({ track, max }: { track: [number, number, number, number][]; max: number }) {
  const W = 320, H = 70;
  const T = Math.max(1, track[track.length - 1][2]), S = Math.max(20, max, ...track.map((p) => p[3]));
  const pts = track.map((p) => `${(p[2] / T) * W},${H - (p[3] / S) * (H - 6)}`).join(' ');
  return (
    <div>
      <div className="flex justify-between text-[10px] font-bold uppercase text-muted"><span>Speed</span><span>max {Math.round(S)} km/h</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" preserveAspectRatio="none" role="img" aria-label="Speed over the ride">
        <polygon points={`0,${H} ${pts} ${W},${H}`} fill="var(--accent)" opacity=".18" />
        <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[10px] text-muted"><span>0</span><span>{formatDuration(T)}</span></div>
    </div>
  );
}

function TripsTab({ trips, onOpen }: { trips: Trip[]; onOpen: (t: Trip) => void }) {
  const [sort, setSort] = useState<'new' | 'long' | 'fast'>('new');
  const xs = [...trips].sort((a, b) => (sort === 'long' ? b.distanceKm - a.distanceKm : sort === 'fast' ? b.maxSpeedKmh - a.maxSpeedKmh : b.startedAt - a.startedAt));
  const months = new Map<string, Trip[]>();
  if (sort === 'new') xs.forEach((t) => { const k = new Date(t.startedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); months.set(k, [...(months.get(k) ?? []), t]); });
  else months.set(sort === 'long' ? 'Longest rides' : 'Fastest rides', xs.slice(0, 30));
  return (
    <section className="space-y-3">
      <div className="flex gap-2">{([['new', 'Newest'], ['long', 'Longest'], ['fast', 'Fastest']] as const).map(([k, l]) => <button key={k} className={`qa press ${sort === k ? '!bg-accent !text-black' : ''}`} onClick={() => setSort(k)}>{l}</button>)}</div>
      {xs.length === 0 && <div className="text-sm text-muted">No rides yet.</div>}
      {[...months.entries()].map(([m, ts]) => (
        <div key={m} className="space-y-1">
          <div className="label">{m} · {ts.reduce((s, t) => s + t.distanceKm, 0).toFixed(0)} km</div>
          {ts.map((t) => (
            <button key={t.id} className="card press flex w-full items-center gap-3 p-3 text-left" onClick={() => onOpen(t)}>
              <div className="w-11 shrink-0 text-center"><div className="ktm-num text-xl leading-none">{new Date(t.startedAt).getDate()}</div><div className="text-[10px] uppercase text-muted">{new Date(t.startedAt).toLocaleDateString(undefined, { month: 'short' })}</div></div>
              <div className="min-w-0 flex-1"><div className="truncate font-bold">{t.fromName ? `${t.fromName} → ` : ''}{t.destName}</div><div className="text-xs text-muted">{t.distanceKm} km · {formatDuration(t.movingS ?? t.durationS)} · max {t.maxSpeedKmh} km/h</div></div>
              <Icon name="chevronRight" size={16} className="text-muted" />
            </button>
          ))}
        </div>
      ))}
    </section>
  );
}

function PlacesTab({ trips, onGo }: { trips: Trip[]; onGo: (p: Place) => void }) {
  const ps = useMemo(() => placeStats(trips), [trips]);
  return (
    <section className="space-y-2">
      <div className="label">Places you stop at most</div>
      {ps.length === 0 && <div className="text-sm text-muted">Places appear here after a few rides.</div>}
      {ps.slice(0, 40).map((p, i) => (
        <div key={p.key} className="card flex items-center gap-3 p-3">
          <span className="ktm-num grid h-9 w-9 shrink-0 place-items-center bg-accent text-black" style={{ clipPath: 'polygon(0 0,80% 0,100% 20%,100% 100%,20% 100%,0 80%)' }}>{i + 1}</span>
          <div className="min-w-0 flex-1"><div className="truncate font-bold">{p.name}</div><div className="text-xs text-muted">{p.visits} visit{p.visits === 1 ? '' : 's'}{p.minutes ? ` · ${formatDuration(p.minutes * 60)} total` : ''} · last {new Date(p.last).toLocaleDateString()}</div></div>
          <button className="qa press" onClick={() => onGo({ id: `pl-${p.key}`, name: p.name, address: '', location: p.location })}><Icon name="route" size={14} />Go</button>
        </div>
      ))}
    </section>
  );
}

function InsightsTab({ trips }: { trips: Trip[] }) {
  const ins = useMemo(() => insights(trips), [trips]);
  const maxKm = Math.max(1, ...ins.last14.map((d) => d.km));
  const diff = ins.thisWeekKm - ins.lastWeekKm;
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Stat l="This week" v={`${ins.thisWeekKm}`} u={`km · ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} vs last week`} />
        <Stat l="All time" v={`${ins.totalKm}`} u={`km · ${ins.rides} rides`} />
      </div>
      <div className="card p-3">
        <div className="label">Last 14 days</div>
        <div className="mt-2 flex h-28 items-end gap-1">
          {ins.last14.map((d) => (
            <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
              <div className="w-full origin-bottom bg-accent transition-transform duration-500" style={{ height: `${Math.max(2, (d.km / maxKm) * 96)}px`, opacity: d.km ? 1 : 0.25 }} title={`${d.km} km`} />
              <span className="text-[9px] text-muted">{new Date(d.day).getDate()}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat l="Longest ride" v={ins.longest ? `${ins.longest.distanceKm}` : '—'} u={ins.longest ? `km · ${ins.longest.destName}` : ''} />
        <Stat l="Top speed" v={ins.fastest ? `${ins.fastest.maxSpeedKmh}` : '—'} u={ins.fastest ? `km/h · ${new Date(ins.fastest.startedAt).toLocaleDateString()}` : ''} />
        <Stat l="Average ride" v={`${ins.avgRideKm}`} u="km" />
        <Stat l="Favourite day" v={ins.busiestDay ? ins.busiestDay.slice(0, 3) : '—'} u={ins.busiestDay ? 'most km ridden' : ''} />
      </div>
    </section>
  );
}
