import { describe, it, expect, vi, afterEach } from 'vitest';
vi.hoisted(() => { const m = new Map<string, string>(); (globalThis as any).localStorage ??= { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; (globalThis as any).document ??= { documentElement: { classList: { toggle() {} }, style: { setProperty() {} } } }; });
import { parseLocationText, isShortMapsLink, overpassNearby, OVERPASS_MIRRORS } from '../src/lib/maps/osm';
import { cacheKey, isTileUrl, tilesIn, countTiles, bboxAround, lng2x, lat2y } from '../src/lib/maps/offline';

describe('pasted locations', () => {
  it('reads the exact pin from a Google Maps place link', () => {
    const p = parseLocationText('https://www.google.com/maps/place/EFI+Bike+House/@6.9000,81.2000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d6.9123456!4d81.2345678!16s');
    expect(p).toMatchObject({ name: 'EFI Bike House', location: { lat: 6.9123456, lng: 81.2345678 } });
  });
  it('reads ?q= links, map-centre links and bare coordinates', () => {
    expect(parseLocationText('https://maps.google.com/?q=6.91,81.23')?.location).toEqual({ lat: 6.91, lng: 81.23 });
    expect(parseLocationText('https://www.google.com/maps/@6.5,80.1,15z')?.location).toEqual({ lat: 6.5, lng: 80.1 });
    expect(parseLocationText(' 6.912345, 81.234567 ')?.location).toEqual({ lat: 6.912345, lng: 81.234567 });
    expect(parseLocationText('6.9 81.2')?.location).toEqual({ lat: 6.9, lng: 81.2 });
  });
  it('ignores ordinary searches and spots short links', () => {
    expect(parseLocationText('EFI bike house')).toBeNull();
    expect(parseLocationText('Galle Road 12')).toBeNull();
    expect(isShortMapsLink('https://maps.app.goo.gl/AbCd123')).toBe(true);
    expect(isShortMapsLink('https://example.com')).toBe(false);
  });
});

describe('nearby search fallbacks', () => {
  afterEach(() => vi.unstubAllGlobals());
  const at = { lat: 6.92, lng: 81.23 };
  const el = (n: number) => ({ elements: Array.from({ length: n }, (_, i) => ({ type: 'node', id: i, lat: 6.9 + i / 100, lon: 81.2, tags: { name: `F${i}` } })) });
  it('tries the next Overpass server when one fails', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(u); return u.startsWith(OVERPASS_MIRRORS[0]) ? { ok: false, status: 504, json: async () => ({}) } : { ok: true, status: 200, json: async () => el(4) }; }));
    const r = await overpassNearby('fuel', at);
    expect(r).toHaveLength(4);
    expect(urls[1].startsWith(OVERPASS_MIRRORS[1])).toBe(true);
  });
  it('widens the radius in the countryside', async () => {
    const radii: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { const m = /around%3A(\d+)/.exec(u); radii.push(m?.[1] ?? ''); return { ok: true, status: 200, json: async () => (m?.[1] === '40000' ? el(2) : el(0)) }; }));
    const r = await overpassNearby('fuel', at);
    expect(radii).toEqual(['5000', '15000', '40000']);
    expect(r).toHaveLength(2);
  });
  it('falls back to Photon, and explains when nothing is reachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.includes('photon') ? { ok: true, status: 200, json: async () => ({ features: [{ geometry: { coordinates: [81.2, 6.9] }, properties: { name: 'Lanka IOC', osm_type: 'N', osm_id: 1 } }] }) } : { ok: false, status: 429, json: async () => ({}) })));
    expect((await overpassNearby('fuel', at))[0].name).toBe('Lanka IOC');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await expect(overpassNearby('fuel', at)).rejects.toThrow(/mobile data/);
  });
});

describe('offline maps', () => {
  it('keys tiles without the data version so saved tiles survive map updates', () => {
    const a = cacheKey('ofm://tiles.openfreemap.org/planet/20251201_001/14/12345/6789.pbf');
    const b = cacheKey('https://tiles.openfreemap.org/planet/20260301_002/14/12345/6789.pbf');
    expect(a).toBe(b);
    expect(isTileUrl(a)).toBe(true);
    expect(isTileUrl('https://tiles.openfreemap.org/fonts/Noto%20Sans/0-255.pbf')).toBe(false);
    expect(cacheKey('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf')).toBe(cacheKey('ofm://tiles.openfreemap.org/fonts/Noto Sans Regular/0-255.pbf'));
  });
  it('tile maths matches the standard slippy-map scheme', () => {
    expect([lng2x(0, 1), lat2y(0, 1)]).toEqual([1, 1]);
    expect([lng2x(79.8612, 14), lat2y(6.9271, 14)]).toEqual([11826, 7875]);
  });
  it('counts a 10 km area at a sensible size and includes the centre tile', () => {
    const c = { lat: 6.9271, lng: 79.8612 };
    const b = bboxAround(c, 10);
    const n = countTiles(b, 6, 14);
    expect(n).toBeGreaterThan(100);
    expect(n).toBeLessThan(400);
    expect([...tilesIn(b, 14, 14)].some(([, x, y]) => x === 11826 && y === 7875)).toBe(true);
  });
});

import { tileTouchesSriLanka, countryTiles } from '../src/lib/maps/offline';
describe('whole Sri Lanka pack', () => {
  it('keeps land and coast tiles, drops open sea', () => {
    expect(tileTouchesSriLanka(14, lng2x(79.8612, 14), lat2y(6.9271, 14))).toBe(true);   // Colombo
    expect(tileTouchesSriLanka(14, lng2x(81.0559, 14), lat2y(6.9934, 14))).toBe(true);   // Badulla
    expect(tileTouchesSriLanka(14, lng2x(80.2167, 14), lat2y(9.8167, 14))).toBe(true);   // Point Pedro
    expect(tileTouchesSriLanka(14, lng2x(81.9, 14), lat2y(9.8, 14))).toBe(false);        // Bay of Bengal
    expect(tileTouchesSriLanka(14, lng2x(79.5, 14), lat2y(5.9, 14))).toBe(false);         // sea SW of Galle
  });
  it('sizes the three levels sensibly', () => {
    const [a, b, c] = [12, 13, 14].map(countryTiles);
    expect(a).toBeLessThan(b); expect(b).toBeLessThan(c);
    expect(c).toBeLessThan(25000);
  });
});
