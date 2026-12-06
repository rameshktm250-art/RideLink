import { useEffect, useState } from 'react';
import type { Route } from '../../lib/nav/types';
import { rideWeatherCached, wxIcon, type RideWeather } from '../../lib/weather';

const TONE: Record<string, string> = { rain: 'text-sky-300', showers: 'text-sky-300', sun: 'text-amber-300', heat: 'text-red-300', cold: 'text-cyan-200', wind: 'text-teal-200', dark: 'text-indigo-200', ok: 'text-emerald-300' };
const EMOJI: Record<string, string> = { rain: '🌧️', showers: '🌦️', sun: '🧥', heat: '🥵', cold: '🧣', wind: '💨', dark: '🌙', ok: '👍' };

/** Weather along the route at the time you'll be there, with what to wear / pack. */
export function RideWeatherCard({ route, compact = false }: { route: Route | undefined; compact?: boolean }) {
  const [w, setW] = useState<RideWeather | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!route) return; let dead = false; setErr(false);
    rideWeatherCached(route).then((r) => { if (!dead) setW(r); }).catch(() => { if (!dead) setErr(true); });
    return () => { dead = true; };
  }, [route?.id]); // eslint-disable-line
  if (!route) return null;
  if (err) return compact ? null : <div className="rounded-2xl bg-panel2 p-3 text-xs text-muted">Weather needs internet. It will show when you're online.</div>;
  if (!w) return compact ? null : <div className="shimmer h-24 rounded-2xl" />;
  const top = w.advice[0];
  if (compact) return (
    <div className={`chip pop pointer-events-auto max-w-full !bg-black/80 text-xs ${TONE[top.kind]}`}>{EMOJI[top.kind]} {top.title}</div>
  );
  return (
    <section className="rise space-y-2 rounded-2xl border border-line bg-panel2 p-3" aria-label="Ride weather">
      <div className="flex items-center justify-between"><div className="label">Ride weather</div><div className="text-[10px] text-muted">at the time you pass each point</div></div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {w.points.map((p, i) => (
          <div key={i} className="min-w-[64px] flex-1 rounded-xl bg-panel px-2 py-1.5 text-center">
            <div className="text-[10px] text-muted">{i === 0 ? 'Start' : i === w.points.length - 1 ? 'Arrive' : `${Math.round(p.km)} km`}</div>
            <div className="text-lg leading-6">{wxIcon(p.code, p.isDay)}</div>
            <div className="text-sm font-bold">{Math.round(p.tempC)}°</div>
            <div className={`text-[10px] ${p.rainProb >= 50 ? 'text-sky-300' : 'text-muted'}`}>💧{p.rainProb}%</div>
          </div>
        ))}
      </div>
      <ul className="space-y-1.5">
        {w.advice.map((a) => (
          <li key={a.kind} className="flex gap-2 text-sm"><span>{EMOJI[a.kind]}</span><span><b className={TONE[a.kind]}>{a.title}.</b> <span className="text-muted">{a.text}</span></span></li>
        ))}
      </ul>
    </section>
  );
}
