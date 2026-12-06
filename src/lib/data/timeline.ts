import type { LatLng } from '../geo';
import { haversine } from '../geo';
import type { Trip } from './types';

export type DayEntry =
  | { type: 'visit'; name: string; location?: LatLng; start?: number; end?: number }
  | { type: 'ride'; trip: Trip }
  | { type: 'gap'; fromName: string; toName: string; km: number; start: number; end: number };

export const tripStart = (t: Trip): LatLng | undefined => (t.track?.length ? { lat: t.track[0][0], lng: t.track[0][1] } : undefined);
export const tripEnd = (t: Trip): LatLng | undefined => (t.track?.length ? { lat: t.track[t.track.length - 1][0], lng: t.track[t.track.length - 1][1] } : t.destLocation);

const MIN_VISIT_MS = 3 * 60000;
const SAME_PLACE_KM = 0.3;

/**
 * A day like Google Timeline: where you were (visits), how you moved (rides), and unrecorded movement (gaps).
 * Visits are inferred from where one ride ends and the next begins.
 */
export function buildDay(trips: Trip[]): DayEntry[] {
  const ts = [...trips].sort((a, b) => a.startedAt - b.startedAt);
  const out: DayEntry[] = [];
  ts.forEach((t, i) => {
    if (i === 0 && t.fromName) out.push({ type: 'visit', name: t.fromName, location: tripStart(t), end: t.startedAt });
    out.push({ type: 'ride', trip: t });
    const next = ts[i + 1];
    const end = tripEnd(t);
    if (!next) { out.push({ type: 'visit', name: t.destName, location: end, start: t.endedAt }); return; }
    const nStart = tripStart(next);
    const km = end && nStart ? haversine(end, nStart) / 1000 : 0;
    if (km > SAME_PLACE_KM) {
      out.push({ type: 'visit', name: t.destName, location: end, start: t.endedAt });
      out.push({ type: 'gap', fromName: t.destName, toName: next.fromName || 'next ride', km: +km.toFixed(1), start: t.endedAt, end: next.startedAt });
    } else if (next.startedAt - t.endedAt >= MIN_VISIT_MS) {
      out.push({ type: 'visit', name: t.destName, location: end, start: t.endedAt, end: next.startedAt });
    }
  });
  return out;
}

export interface PlaceStat { key: string; name: string; location: LatLng; visits: number; minutes: number; last: number }

/** Most-visited places across all rides (destinations and long stops), grouped within ~200 m. */
export function placeStats(trips: Trip[]): PlaceStat[] {
  const map = new Map<string, PlaceStat & { names: Map<string, number> }>();
  const byDay = new Map<string, Trip[]>();
  for (const t of trips) { const k = new Date(t.startedAt).toDateString(); byDay.set(k, [...(byDay.get(k) ?? []), t]); }
  for (const day of byDay.values()) {
    for (const e of buildDay(day)) {
      if (e.type !== 'visit' || !e.location) continue;
      const key = `${e.location.lat.toFixed(3)},${e.location.lng.toFixed(3)}`;
      const cur = map.get(key) ?? { key, name: e.name, location: e.location, visits: 0, minutes: 0, last: 0, names: new Map() };
      cur.visits++;
      if (e.start && e.end) cur.minutes += (e.end - e.start) / 60000;
      cur.last = Math.max(cur.last, e.start ?? e.end ?? 0);
      cur.names.set(e.name, (cur.names.get(e.name) ?? 0) + 1);
      map.set(key, cur);
    }
  }
  return [...map.values()].map(({ names, ...p }) => ({ ...p, name: [...names.entries()].sort((a, b) => b[1] - a[1])[0][0], minutes: Math.round(p.minutes) }))
    .sort((a, b) => b.visits - a.visits || b.minutes - a.minutes);
}

export function insights(trips: Trip[], now = Date.now()) {
  const day = 86400000;
  const sod = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const today = sod(now);
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d0 = today - (13 - i) * day;
    return { day: d0, km: +trips.filter((t) => t.startedAt >= d0 && t.startedAt < d0 + day).reduce((s, t) => s + t.distanceKm, 0).toFixed(1) };
  });
  const weekStart = today - ((new Date(today).getDay() + 6) % 7) * day; // Monday
  const sum = (from: number, to: number) => trips.filter((t) => t.startedAt >= from && t.startedAt < to).reduce((s, t) => s + t.distanceKm, 0);
  const dow = Array(7).fill(0); trips.forEach((t) => (dow[new Date(t.startedAt).getDay()] += t.distanceKm));
  const busiest = dow.indexOf(Math.max(...dow));
  return {
    last14,
    thisWeekKm: +sum(weekStart, today + day).toFixed(1),
    lastWeekKm: +sum(weekStart - 7 * day, weekStart).toFixed(1),
    totalKm: +trips.reduce((s, t) => s + t.distanceKm, 0).toFixed(1),
    rides: trips.length,
    longest: [...trips].sort((a, b) => b.distanceKm - a.distanceKm)[0],
    fastest: [...trips].sort((a, b) => b.maxSpeedKmh - a.maxSpeedKmh)[0],
    avgRideKm: trips.length ? +(trips.reduce((s, t) => s + t.distanceKm, 0) / trips.length).toFixed(1) : 0,
    busiestDay: trips.length ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][busiest] : '',
  };
}
