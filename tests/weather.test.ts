import { describe, it, expect } from 'vitest';
import { rideWeather, adviseRide, samplePoints, type WxPoint } from '../src/lib/weather';

const path = Array.from({ length: 61 }, (_, i) => ({ lat: 6.03 + i * 0.01, lng: 80.21 + i * 0.01 }));
const cum = path.map((_, i) => i * 1000);
const route: any = { id: 'r', distanceM: 60000, durationS: 3600, path, cum, steps: [] };
const T0 = Date.parse('2026-12-06T08:00:00Z');

describe('ride weather', () => {
  it('samples start, every ~20 km and the end, at the time you get there', () => {
    const s = samplePoints(route, T0);
    expect(s.length).toBe(4); expect(s[0].km).toBe(0); expect(s[3].km).toBe(60);
    expect(s[3].etaMs - T0).toBe(3600_000);
  });
  it('reads each point at its own arrival hour and warns about rain ahead', async () => {
    const hours = Array.from({ length: 24 }, (_, h) => `2026-12-06T${String(h).padStart(2, '0')}:00`);
    const loc = (rainAt9: boolean) => ({ utc_offset_seconds: 0, hourly: { time: hours, temperature_2m: hours.map(() => 29), apparent_temperature: hours.map(() => 31), precipitation_probability: hours.map((_, h) => (rainAt9 && h === 9 ? 80 : 5)), precipitation: hours.map((_, h) => (rainAt9 && h === 9 ? 2.4 : 0)), weather_code: hours.map(() => 2), uv_index: hours.map(() => 9), wind_gusts_10m: hours.map(() => 20), is_day: hours.map(() => 1) } });
    const urls: string[] = [];
    const w = await rideWeather(route, T0, async (u) => { urls.push(u); return [loc(false), loc(false), loc(false), loc(true)]; });
    expect(urls[0]).toContain('latitude=6.0300');
    expect(w.points[3].rainProb).toBe(80);   // arrive 09:00 → rain there
    expect(w.points[0].rainProb).toBe(5);    // start 08:00 dry
    expect(w.advice[0].kind).toBe('rain');
    expect(w.advice.some((a) => a.kind === 'sun')).toBe(true); // UV 9 → jacket for sunburn
  });
  it('falls back to hourly when 15-minute data is refused', async () => {
    let n = 0;
    const one = { utc_offset_seconds: 0, hourly: { time: ['2026-12-06T08:00'], temperature_2m: [24], precipitation_probability: [0], precipitation: [0], weather_code: [0], uv_index: [2], wind_gusts_10m: [10], is_day: [1] } };
    const w = await rideWeather(route, T0, async (u) => { n++; if (u.includes('minutely_15')) throw new Error('400'); return [one, one, one, one]; });
    expect(n).toBe(2); expect(w.advice[0].kind).toBe('ok');
  });
  it('cold hill country and night arrival', () => {
    const p = (o: Partial<WxPoint>): WxPoint => ({ at: { lat: 7, lng: 80.7 }, km: 0, etaMs: T0, tempC: 20, feelsC: 20, rainProb: 0, rainMm: 0, uv: 0, gustKmh: 10, code: 1, isDay: true, ...o });
    const a = adviseRide([p({}), p({ km: 50, feelsC: 13, isDay: false })]).map((x) => x.kind);
    expect(a).toContain('cold'); expect(a).toContain('dark');
  });
});
