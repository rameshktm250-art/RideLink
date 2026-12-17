import { useEffect, useState } from 'react';
import type { Route, Place } from '../../lib/nav/types';
import { rideWeatherCached, wxIcon, type RideWeather } from '../../lib/weather';
import { nearby } from '../../lib/maps/places';
import { haversine } from '../../lib/geo';
import { formatClock } from '../../lib/format';

const TIP: Record<string, string> = { rain: '🧥', showers: '🌦️', sun: '🕶️', heat: '💧', cold: '🧣', wind: '💨', dark: '🔦', ok: '👍' };

/**
 * Under Go on the route card: what the ride will be like. Weather at the time you pass each part, what to take
 * (rain jacket, water, sunglasses), and if rain is coming, where to wait it out (fuel stations have roofs).
 */
export function PreviewInfo({ route }: { route: Route | undefined }) {
  const [w, setW] = useState<RideWeather | null>(null);
  const [err, setErr] = useState(false);
  const [shelter, setShelter] = useState<{ p: Place; km: number } | null>(null);
  useEffect(() => {
    if (!route) return; let dead = false; setErr(false); setW(null); setShelter(null);
    rideWeatherCached(route).then((r) => {
      if (dead) return; setW(r);
      const wet = r.points.find((p) => p.rainProb >= 50 || p.rainMm >= 0.5);
      if (wet) nearby('fuel', wet.at, 6000).then((list) => {
        if (dead || !list.length) return;
        const best = list.map((p) => ({ p, d: haversine(wet.at, p.location) })).sort((a, b) => a.d - b.d)[0];
        setShelter({ p: best.p, km: Math.round(wet.km) });
      }).catch(() => {});
    }).catch(() => { if (!dead) setErr(true); });
    return () => { dead = true; };
  }, [route?.id]); // eslint-disable-line
  if (!route) return null;
  if (err) return <div className="pv-row"><span className="pv-ic">☁️</span><span className="pv-t">Weather shows when you're online</span></div>;
  if (!w) return <div className="pv-skel shimmer" />;
  const top = w.advice[0];
  const wet = w.points.find((p) => p.rainProb >= 50 || p.rainMm >= 0.5);
  const hot = Math.max(...w.points.map((p) => p.tempC));
  return (
    <div className="pv">
      <div className="pv-strip">
        {w.points.map((p, i) => (
          <div key={i} className={`pv-pt ${p.rainProb >= 50 ? 'wet' : ''}`}>
            <span className="pv-k">{i === 0 ? 'Now' : i === w.points.length - 1 ? 'Arrive' : `${Math.round(p.km)} km`}</span>
            <span className="text-[17px] leading-6">{wxIcon(p.code, p.isDay)}</span>
            <b>{Math.round(p.tempC)}°</b>
            <span className={`pv-k ${p.rainProb >= 50 ? '!text-sky-300' : ''}`}>{p.rainProb}%</span>
          </div>
        ))}
      </div>
      <div className="pv-row"><span className="pv-ic">{TIP[top.kind] ?? '👍'}</span><span className="pv-t"><b>{top.title}.</b> {top.text}</span></div>
      {wet && (
        <div className="pv-row"><span className="pv-ic">🏠</span>
          <span className="pv-t"><b>Rain around {Math.round(wet.km)} km</b> ({formatClock(new Date(wet.etaMs))}).{shelter ? <> Shelter: <b>{shelter.p.name}</b> nearby.</> : ' Fuel stations and bus halts on the way have roofs.'}</span>
        </div>
      )}
      {!wet && hot >= 31 && <div className="pv-row"><span className="pv-ic">💧</span><span className="pv-t"><b>Hot ride ({Math.round(hot)}°).</b> Carry water; stop in shade every hour.</span></div>}
    </div>
  );
}
