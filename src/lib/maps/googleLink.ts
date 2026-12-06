/**
 * Turn a Google Maps share link into coordinates.
 * iPhone share links of named places (maps.app.goo.gl/…?g_st=ic) redirect to "maps.google.com/?q=<name>&ftid=…"
 * with NO coordinates, so we open that page natively (no CORS in the app) and read the place's position from it.
 */
import type { Place } from '../nav/types';
import { parseLocationText } from './osm';

const ok = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/** Coordinates inside a Google Maps page, most precise source first. */
export function coordsFromGoogleHtml(html: string): { lat: number; lng: number } | null {
  const h = html.replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
  const tries: [RegExp, (m: RegExpExecArray) => [number, number]][] = [
    [/!3d(-?\d{1,2}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})/, (m) => [+m[1], +m[2]]],                 // place pin
    [/\[null,null,(-?\d{1,2}\.\d{4,}),(-?\d{1,3}\.\d{4,})\]/, (m) => [+m[1], +m[2]]],       // place data blob
    [/[?&]center=(-?\d{1,2}\.\d{3,})(?:%2C|,)(-?\d{1,3}\.\d{3,})/, (m) => [+m[1], +m[2]]],  // og:image static map
    [/markers=(-?\d{1,2}\.\d{3,})(?:%2C|,)(-?\d{1,3}\.\d{3,})/, (m) => [+m[1], +m[2]]],
    [/@(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,}),\d/, (m) => [+m[1], +m[2]]],                  // canonical URL
    [/APP_INITIALIZATION_STATE=\[\[\[[\d.]+,(-?\d{1,3}\.\d{3,}),(-?\d{1,2}\.\d{3,})\]/, (m) => [+m[2], +m[1]]], // viewport (lng, lat)
  ];
  for (const [re, f] of tries) { const m = re.exec(h); if (m) { const [lat, lng] = f(m); if (ok(lat, lng)) return { lat, lng }; } }
  return null;
}

/** Name from the link (q= or /place/) or the page title. */
export function nameFromGoogle(url: string, html = ''): string {
  try {
    const u = new URL(url);
    const q = u.searchParams.get('q') ?? u.searchParams.get('query');
    if (q && !/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(q)) return q.split(',')[0].trim();
    const p = /\/maps\/place\/([^/@?]+)/.exec(u.pathname);
    if (p) return decodeURIComponent(p[1].replace(/\+/g, ' '));
  } catch { /* not a URL */ }
  const t = /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/.exec(html) ?? /<title>([^<]+)<\/title>/.exec(html);
  const name = t?.[1]?.split(/ · | - Google Maps/)[0]?.trim();
  return name && name !== 'Google Maps' ? name : '';
}

/**
 * Google place ids look like "0x3ae45ca65f1004c3:0x9d…". The first half is the S2 geometry cell of the place,
 * so it decodes straight to coordinates — no extra download, works even when Google hides the coordinates.
 */
const POS_TO_IJ = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]];
const POS_TO_ORIENT = [1, 0, 0, 3];
export function s2CellToLatLng(hex: string): { lat: number; lng: number } | null {
  let id: bigint;
  try { id = BigInt('0x' + hex.replace(/^0x/i, '')); } catch { return null; }
  const face = Number(id >> 61n);
  if (face > 5 || id === 0n) return null;
  const p = (id >> 1n) & ((1n << 60n) - 1n);
  let i = 0, j = 0, o = face & 1;
  for (let k = 0; k < 30; k++) {
    const pos = Number((p >> BigInt(58 - 2 * k)) & 3n);
    const ij = POS_TO_IJ[o][pos];
    i = i * 2 + (ij >> 1); j = j * 2 + (ij & 1); o ^= POS_TO_ORIENT[pos];
  }
  const uv = (st: number) => (st >= 0.5 ? (4 * st * st - 1) / 3 : (1 - 4 * (1 - st) * (1 - st)) / 3);
  const u = uv((i + 0.5) / 2 ** 30), v = uv((j + 0.5) / 2 ** 30);
  const [x, y, z] = [[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]][face];
  const lat = (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI, lng = (Math.atan2(y, x) * 180) / Math.PI;
  return ok(lat, lng) ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : null;
}

/** Find a Google place id anywhere in a URL or page (ftid=, !1s0x…, encoded inside consent redirects…). */
export function coordsFromPlaceId(text: string): { lat: number; lng: number } | null {
  let t = text;
  for (let n = 0; n < 3; n++) { try { const d = decodeURIComponent(t); if (d === t) break; t = d; } catch { break; } }
  const m = /0x([0-9a-f]{12,16}):0x[0-9a-f]{4,16}/i.exec(t);
  return m ? s2CellToLatLng(m[1]) : null;
}

/** ftid "0x…:0x…" → customer id for maps.google.com/?cid=… */
export function cidFromFtid(url: string): string | null {
  const m = /ftid=0x[0-9a-f]+:0x([0-9a-f]+)/i.exec(url);
  return m ? BigInt('0x' + m[1]).toString() : null;
}

export const isGoogleMapsLink = (t: string) => /^https?:\/\/((maps\.app\.goo\.gl|goo\.gl\/maps)\/|(www\.|maps\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+\/)/i.test(t.trim());

type Get = (url: string, ua?: string) => Promise<{ url: string; html: string }>;
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

/** Resolve any Google Maps link to a Place. `get` follows redirects and returns the final URL and page HTML. */
export async function resolveGoogleLink(link: string, get: Get): Promise<Place | null> {
  link = link.trim();
  const direct = parseLocationText(link);
  if (direct) return direct;
  const mk = (c: { lat: number; lng: number }, name: string): Place =>
    ({ id: `gm-${c.lat.toFixed(6)},${c.lng.toFixed(6)}`, name: name || 'Google Maps place', address: `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`, location: c });
  const inLink = coordsFromPlaceId(link);
  if (inLink) return mk(inLink, nameFromGoogle(link));

  // open the short link (follows redirects); try a second browser identity if Google answers oddly
  let first: { url: string; html: string } | null = null;
  for (const ua of [DESKTOP_UA, 'curl/8.4.0']) {
    try { first = await get(link, ua); } catch { continue; }
    if (coordsFromPlaceId(first.url + first.html) || parseLocationText(first.url) || coordsFromGoogleHtml(first.html)) break;
  }
  if (!first) throw new Error('offline');
  const name = nameFromGoogle(first.url, first.html);
  // 1) exact pin in the final URL, 2) Google place id → cell centre, 3) anything in the page
  const pin = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(decodeURIComponent(first.url));
  if (pin && ok(+pin[1], +pin[2])) return mk({ lat: +pin[1], lng: +pin[2] }, name);
  const byId = coordsFromPlaceId(first.url) ?? coordsFromPlaceId(first.html);
  if (byId) return mk(byId, name);
  const fromUrl = parseLocationText(first.url);
  if (fromUrl) return { ...fromUrl, name: name || fromUrl.name };
  let coords = coordsFromGoogleHtml(first.html);
  if (!coords) {
    const cid = cidFromFtid(first.url);
    for (const u of [cid ? `https://maps.google.com/?cid=${cid}&hl=en` : ''].filter(Boolean)) {
      try { const r = await get(u); coords = coordsFromPlaceId(r.url + r.html) ?? parseLocationText(r.url)?.location ?? coordsFromGoogleHtml(r.html); } catch { /* next */ }
    }
  }
  return coords ? mk(coords, name) : null;
}

/** The app's native HTTP (no CORS): follows redirects, returns final URL + body. */
export async function nativeGet(url: string, ua = DESKTOP_UA): Promise<{ url: string; html: string }> {
  const { CapacitorHttp } = await import('@capacitor/core');
  const r = await CapacitorHttp.get({ url, headers: { 'User-Agent': ua, 'Accept-Language': 'en' }, responseType: 'text' as any, connectTimeout: 10000, readTimeout: 15000 });
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
  return { url: r.url || url, html: typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '') };
}
