import { useMemo, useState } from 'react';
import { useCollection } from '../state/data';
import { useNav } from '../state/nav';
import type { Rider, Trip } from '../lib/data/types';
import { Page, PageHeader } from '../components/Header';
import { Icon } from '../components/Icon';
import { Expand } from '../components/Sheet';
import { formatDuration, formatClock } from '../lib/format';
import { shareText } from '../lib/native/share';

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
      <PageHeader title="Timeline" sub="Your rides" />
      <Page>
        {/* record */}
        <section className={`card ktm-cut flex items-center gap-3 p-3 ${nav.recording ? '!border-red-500' : ''}`}>
          <span className={`grid h-11 w-11 place-items-center rounded-full ${nav.recording ? 'bg-red-600 animate-pulse' : 'bg-accent'} text-black`}><Icon name={nav.recording ? 'clock' : 'play'} size={20} /></span>
          <div className="min-w-0 flex-1">
            <div className="font-extrabold uppercase">{nav.recording ? 'Recording ride…' : 'Record a ride'}</div>
            <div className="text-xs text-muted">{nav.recording ? `Started ${formatClock(new Date(nav.startedAt))} · top ${Math.round(nav.maxSpeed)} km/h` : 'Logs route, time and speed without navigation. Navigation rides are logged automatically.'}</div>
          </div>
          {nav.recording
            ? <button className="btn btn-danger press ktm-cut !rounded-none" onClick={() => nav.stopRecording(true)}>Stop</button>
            : <button className="btn btn-primary press ktm-cut !rounded-none" disabled={nav.mode === 'navigating'} onClick={() => nav.startRecording()}>Start</button>}
        </section>

        {/* date strip */}
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4" role="tablist" aria-label="Pick a day">
          {days.map((t) => {
            const dt = new Date(t), sel = t === day;
            return (
              <button key={t} role="tab" aria-selected={sel} onClick={() => { setDay(t); setOpen(null); }}
                className={`press flex w-12 shrink-0 flex-col items-center rounded-lg py-1.5 ${sel ? 'bg-accent text-black' : 'bg-panel2'}`}>
                <span className="text-[10px] font-bold uppercase opacity-70">{dt.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                <span className="ktm-num text-xl leading-none">{dt.getDate()}</span>
                <span className={`mt-1 h-1.5 w-1.5 rounded-full ${has.has(dayKey(t)) ? (sel ? 'bg-black' : 'bg-accent') : 'bg-transparent'}`} />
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

        {/* timeline */}
        <section className="relative space-y-3 pl-5">
          <span className="absolute bottom-2 left-[7px] top-2 w-0.5 bg-line" />
          {list.length === 0 && <div className="py-6 text-sm text-muted">No rides on this day. Rides you navigate or record show up here.</div>}
          {list.map((t, i) => {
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
                      <div className="grid grid-cols-3 gap-2">
                        <button className="qa press justify-center" disabled={!t.destLocation} onClick={() => { if (t.destLocation) { nav.plan({ id: `trip-${t.id}`, name: t.destName, address: '', location: t.destLocation }); location.hash = '#/'; } }}><Icon name="route" size={14} />Go again</button>
                        <button className="qa press justify-center" onClick={() => shareText(`${t.destName}: ${t.distanceKm} km in ${formatDuration(t.movingS ?? t.durationS)}, avg ${t.avgSpeedKmh} km/h, top ${t.maxSpeedKmh} km/h · ${new Date(t.startedAt).toLocaleString()}`)}><Icon name="share" size={14} />Share</button>
                        <button className="qa press justify-center" onClick={() => confirm('Delete this ride?') && trips.remove(t.id)}><Icon name="trash" size={14} />Delete</button>
                      </div>
                    </div>
                  </Expand>
                </div>
              </article>
            );
          })}
        </section>

        {/* month */}
        <section className="card p-3">
          <div className="label">{new Date(day).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
          <div className="mt-1 grid grid-cols-4 gap-2 text-center">
            <Mini l="Rides" v={`${monthTrips.length}`} /><Mini l="km" v={m.km.toFixed(0)} /><Mini l="Time" v={formatDuration(m.s)} /><Mini l="Top" v={`${m.top}`} />
          </div>
        </section>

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
