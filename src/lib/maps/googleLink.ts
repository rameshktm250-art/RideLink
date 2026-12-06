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
    [/markers=(-?\d{1,2}\.\d{3,})(?:%2C|,)(-?\d{1,3}\.\d{3,})/, (m) => [+m[1], +m[2]]],       // a marker is the place
    // NOT used: center=, @lat,lng in the page, APP_INITIALIZATION_STATE — that is the map view around the *viewer*
    // (a real iPhone share page returned Chicago for a place in Galle when opened from a US server)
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

export interface HttpResult { status: number; url: string; html: string; location?: string }
/** fetch one URL; `follow: false` returns the redirect itself (status 30x + Location) instead of following it */
export type Get = (url: string, opts?: { ua?: string; follow?: boolean }) => Promise<HttpResult>;
// Tested against real iPhone share links (maps.app.goo.gl/…?g_st=ic):
//  - desktop Safari UA → 200 "open in app" page, NO redirect, no place data  (this is why links failed before)
//  - iPhone Safari UA / curl / plain URLSession → 302 → maps.google.com?q=<name, address>&ftid=0x…:0x… → www.google.com/maps?…
export const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
export const LINK_UAS = [IPHONE_UA, 'curl/8.4.0'];

/** Everything we can learn from one URL, without any network. */
export function placeFromUrl(url: string): Place | null {
  const direct = parseLocationText(url);
  let dec = url; try { dec = decodeURIComponent(url); } catch { /* keep raw */ }
  const pin = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(dec);
  const name = nameFromGoogle(url);
  const mk = (c: { lat: number; lng: number }): Place =>
    ({ id: `gm-${c.lat.toFixed(6)},${c.lng.toFixed(6)}`, name: name || 'Google Maps place', address: addressFromGoogle(url) || `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`, location: c });
  if (pin && ok(+pin[1], +pin[2])) return mk({ lat: +pin[1], lng: +pin[2] });  // exact pin
  const byId = coordsFromPlaceId(url);                                         // Google place id → its map cell
  if (byId) return mk(byId);
  if (direct) return name ? { ...direct, name } : direct;                      // ?q=lat,lng / @lat,lng in the link itself
  return null;
}

/** "q=Name, street, town" → "street, town" */
export function addressFromGoogle(url: string): string {
  try { const q = new URL(url).searchParams.get('q'); if (q && !/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(q)) return q.split(',').slice(1).join(',').trim(); } catch { /* */ }
  return '';
}

export class LinkError extends Error { constructor(msg: string, public detail: string) { super(msg); } }
type Geocode = (text: string) => Promise<Place | null>;

/**
 * Resolve any Google Maps link to a Place.
 * 1) the link itself; 2) walk the redirects one hop at a time and read each Location header (fast: the
 * place id is in the first redirect, the 800 KB page is never downloaded); 3) followed page as fallback;
 * 4) last resort: look up the name + address from the link with the free geocoder.
 */
export async function resolveGoogleLink(link: string, get: Get, geocode?: Geocode): Promise<Place | null> {
  link = (/https?:\/\/\S+/.exec(link)?.[0] ?? link).trim();
  const here = placeFromUrl(link);
  if (here) return here;
  const tried: string[] = [];
  let lastUrl = link;
  // 2) manual redirect walk
  for (const ua of LINK_UAS) {
    let url = link;
    try {
      for (let hop = 0; hop < 6; hop++) {
        const r = await get(url, { ua, follow: false });
        tried.push(`${ua.slice(0, 6)} ${r.status}${r.location ? ' →' + r.location.slice(8, 40) : ''}`);
        if (r.location) {
          const next = new URL(r.location, url).toString();
          lastUrl = next;
          const p = placeFromUrl(next);
          if (p) return p;
          url = next; continue;
        }
        const p = placeFromUrl(r.url) ?? fromHtml(r.html, r.url);
        if (p) return p;
        break;
      }
    } catch (e: any) { tried.push(`${ua.slice(0, 6)} error ${e?.message ?? e}`); }
  }
  // 3) let the phone follow redirects itself
  for (const ua of LINK_UAS) {
    try {
      const r = await get(link, { ua, follow: true });
      tried.push(`follow ${r.status} ${r.url.slice(8, 40)}`);
      if (r.url !== link) lastUrl = r.url;
      const p = placeFromUrl(r.url) ?? fromHtml(r.html, r.url);
      if (p) return p;
    } catch (e: any) { tried.push(`follow error ${e?.message ?? e}`); }
  }
  // 4) the link told us the name + address but no position: look it up
  const name = nameFromGoogle(lastUrl), addr = addressFromGoogle(lastUrl);
  if (geocode && (name || addr)) {
    const g = await geocode([name, addr].filter(Boolean).join(', ')).catch(() => null) ?? (addr ? await geocode(addr).catch(() => null) : null);
    if (g) return { ...g, name: name || g.name, address: addr || g.address };
  }
  throw new LinkError(tried.some((t) => /error/.test(t)) && !tried.some((t) => / [23]\d\d/.test(t)) ? 'offline' : 'no-place', tried.join(' | '));
}

function fromHtml(html: string, url: string): Place | null {
  const c = coordsFromPlaceId(html) ?? coordsFromGoogleHtml(html);
  if (!c) return null;
  const name = nameFromGoogle(url, html);
  return { id: `gm-${c.lat.toFixed(6)},${c.lng.toFixed(6)}`, name: name || 'Google Maps place', address: addressFromGoogle(url) || `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`, location: c };
}

/** The app's native HTTP (iOS URLSession via CapacitorHttp: no CORS, can stop at redirects). */
export async function nativeGet(url: string, opts: { ua?: string; follow?: boolean } = {}): Promise<HttpResult> {
  const { CapacitorHttp } = await import('@capacitor/core');
  const r = await CapacitorHttp.get({
    url, headers: { 'User-Agent': opts.ua ?? IPHONE_UA, 'Accept-Language': 'en' }, responseType: 'text' as any,
    disableRedirects: opts.follow === false, connectTimeout: 12000, readTimeout: 15000,
  });
  const h = r.headers ?? {};
  const location = h.Location ?? h.location ?? Object.entries(h).find(([k]) => k.toLowerCase() === 'location')?.[1];
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
  return { status: r.status, url: r.url || url, html: typeof r.data === 'string' ? r.data : '', location: r.status >= 300 && r.status < 400 ? location : undefined };
}
