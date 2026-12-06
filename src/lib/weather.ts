/**
 * Ride weather from Open-Meteo (free, no key). We ask for the forecast at several points along the route,
 * each at the time you will actually be there, and turn it into rider advice: rain, sun/UV, heat, cold, wind, dark.
 * Uses the 15-minute forecast for rain where available (more precise than hourly).
 */
import type { Route } from './nav/types';
type LatLng = Route['path'][number];

export interface WxPoint { at: LatLng; km: number; etaMs: number; tempC: number; feelsC: number; rainProb: number; rainMm: number; uv: number; gustKmh: number; code: number; isDay: boolean }
export interface Advice { kind: 'rain' | 'showers' | 'sun' | 'heat' | 'cold' | 'wind' | 'dark' | 'ok'; title: string; text: string }
export interface RideWeather { points: WxPoint[]; advice: Advice[]; fetchedAt: number }

/** Points along the route (start, every ~20 km, end; max 6) with the minute you'll pass them. */
export function samplePoints(route: Route, departMs: number): { at: LatLng; km: number; etaMs: number }[] {
  const total = route.distanceM || route.cum[route.cum.length - 1] || 1;
  const n = Math.max(2, Math.min(6, Math.ceil(total / 20000) + 1));
  const out: { at: LatLng; km: number; etaMs: number }[] = [];
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1), d = f * total;
    let i = route.cum.findIndex((c) => c >= d); if (i < 0) i = route.path.length - 1;
    out.push({ at: route.path[i], km: Math.round(d / 100) / 10, etaMs: departMs + f * (route.trafficDurationS ?? route.durationS) * 1000 });
  }
  return out;
}

type Fetch = (url: string) => Promise<any>;
const jsonFetch: Fetch = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`weather HTTP ${r.status}`); return r.json(); };

const nearest = (times: string[], utcOffsetS: number, ms: number) => {
  let best = 0, bd = Infinity;
  for (let i = 0; i < times.length; i++) { const t = Date.parse(times[i] + 'Z') - utcOffsetS * 1000; const d = Math.abs(t - ms); if (d < bd) { bd = d; best = i; } }
  return best;
};

export async function rideWeather(route: Route, departMs = Date.now(), get: Fetch = jsonFetch): Promise<RideWeather> {
  const pts = samplePoints(route, departMs);
  const q = new URLSearchParams({
    latitude: pts.map((p) => p.at.lat.toFixed(4)).join(','), longitude: pts.map((p) => p.at.lng.toFixed(4)).join(','),
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,uv_index,wind_gusts_10m,is_day',
    minutely_15: 'precipitation', timezone: 'GMT', forecast_days: '3',
  });
  let raw: any;
  try { raw = await get(`https://api.open-meteo.com/v1/forecast?${q}`); }
  catch { q.delete('minutely_15'); raw = await get(`https://api.open-meteo.com/v1/forecast?${q}`); } // 15-min data not offered → hourly only
  const arr: any[] = Array.isArray(raw) ? raw : [raw];
  const points: WxPoint[] = pts.map((p, k) => {
    const w = arr[Math.min(k, arr.length - 1)], h = w.hourly, off = w.utc_offset_seconds ?? 0;
    const i = nearest(h.time, off, p.etaMs);
    let rainMm = h.precipitation?.[i] ?? 0;
    const m = w.minutely_15;
    if (m?.time?.length) { const j = nearest(m.time, off, p.etaMs); const v = m.precipitation?.[j]; if (v != null) rainMm = Math.max(v * 4, 0); } // mm per 15 min → mm/h
    return { ...p, tempC: h.temperature_2m[i], feelsC: h.apparent_temperature?.[i] ?? h.temperature_2m[i], rainProb: h.precipitation_probability?.[i] ?? 0, rainMm, uv: h.uv_index?.[i] ?? 0, gustKmh: h.wind_gusts_10m?.[i] ?? 0, code: h.weather_code?.[i] ?? 0, isDay: (h.is_day?.[i] ?? 1) === 1 };
  });
  return { points, advice: adviseRide(points), fetchedAt: Date.now() };
}

const hm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const STORM = new Set([95, 96, 99]);

/** Turn forecasts into short, practical rider advice (most important first). */
export function adviseRide(p: WxPoint[]): Advice[] {
  const a: Advice[] = [];
  const wet = p.filter((x) => x.rainProb >= 60 || x.rainMm >= 0.5 || STORM.has(x.code));
  const maybe = p.filter((x) => !wet.includes(x) && (x.rainProb >= 30 || x.rainMm >= 0.1));
  const where = (x: WxPoint) => (x.km < 1 ? 'at the start' : x === p[p.length - 1] ? 'near the destination' : `around km ${Math.round(x.km)}`);
  if (wet.length) {
    const x = wet.reduce((m, y) => (y.rainProb + y.rainMm * 20 > m.rainProb + m.rainMm * 20 ? y : m));
    a.push({ kind: 'rain', title: STORM.has(x.code) ? 'Thunderstorm on the way' : 'Rain likely on the ride', text: `${x.rainProb}% chance ${where(x)} about ${hm(x.etaMs)}${x.rainMm >= 0.5 ? ` (${x.rainMm.toFixed(1)} mm/h)` : ''}. Pack the rain suit, slow down on painted lines and corners.` });
  } else if (maybe.length) {
    const x = maybe.reduce((m, y) => (y.rainProb > m.rainProb ? y : m));
    a.push({ kind: 'showers', title: 'Chance of a shower', text: `${x.rainProb}% ${where(x)} about ${hm(x.etaMs)}. Keep a rain layer handy.` });
  }
  const uv = Math.max(...p.map((x) => x.uv));
  if (uv >= 6) a.push({ kind: 'sun', title: uv >= 8 ? `Very strong sun (UV ${Math.round(uv)})` : `Strong sun (UV ${Math.round(uv)})`, text: 'Wear the jacket and gloves even if it is warm: arms and hands burn fast on a bike. Sunscreen on the neck, tinted visor.' });
  const hot = Math.max(...p.map((x) => x.feelsC));
  if (hot >= 33) a.push({ kind: 'heat', title: `Hot: feels like ${Math.round(hot)}°C`, text: 'Mesh or vented jacket, open the vents, drink water before you go and at stops.' });
  const cold = Math.min(...p.map((x) => x.feelsC));
  if (cold <= 18) a.push({ kind: 'cold', title: `Cold: down to ${Math.round(cold)}°C`, text: 'Add a warm layer under the jacket and full gloves (hill country gets chilly, worse with speed).' });
  const gust = Math.max(...p.map((x) => x.gustKmh));
  if (gust >= 40) a.push({ kind: 'wind', title: `Gusty: up to ${Math.round(gust)} km/h`, text: 'Expect crosswinds on open roads and bridges; relax your grip and keep extra space.' });
  const last = p[p.length - 1];
  if (!last.isDay) a.push({ kind: 'dark', title: `Arriving after dark (${hm(last.etaMs)})`, text: 'Clear visor, check lights, watch for unlit vehicles and animals.' });
  if (!a.length) a.push({ kind: 'ok', title: 'Good riding weather', text: `${Math.round(p[0].tempC)}°C, dry. Jacket on as always: it's your skin's best friend.` });
  return a;
}

const cache = new Map<string, RideWeather>();
export async function rideWeatherCached(route: Route, departMs = Date.now()): Promise<RideWeather> {
  const key = `${route.id}|${Math.round(departMs / 600000)}`;
  const hit = cache.get(key); if (hit) return hit;
  const w = await rideWeather(route, departMs); cache.set(key, w); return w;
}

export const wxIcon = (code: number, isDay = true) =>
  code === 0 ? (isDay ? '☀️' : '🌙') : code <= 2 ? (isDay ? '🌤️' : '☁️') : code === 3 ? '☁️' : code <= 48 ? '🌫️' : code <= 67 || (code >= 80 && code <= 82) ? '🌧️' : code <= 77 ? '🌨️' : '⛈️';
