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

/** ftid "0x…:0x…" → customer id for maps.google.com/?cid=… */
export function cidFromFtid(url: string): string | null {
  const m = /ftid=0x[0-9a-f]+:0x([0-9a-f]+)/i.exec(url);
  return m ? BigInt('0x' + m[1]).toString() : null;
}

export const isGoogleMapsLink = (t: string) => /^https?:\/\/((maps\.app\.goo\.gl|goo\.gl\/maps)\/|(www\.|maps\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+\/)/i.test(t.trim());

type Get = (url: string) => Promise<{ url: string; html: string }>;
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

/** Resolve any Google Maps link to a Place. `get` follows redirects and returns the final URL and page HTML. */
export async function resolveGoogleLink(link: string, get: Get): Promise<Place | null> {
  const direct = parseLocationText(link);
  if (direct) return direct;
  const first = await get(link.trim());
  const fromUrl = parseLocationText(first.url);
  if (fromUrl) return { ...fromUrl, name: nameFromGoogle(first.url, first.html) || fromUrl.name };
  let coords = coordsFromGoogleHtml(first.html);
  let name = nameFromGoogle(first.url, first.html);
  // second chance: the place page by customer id, then the plain search page
  if (!coords) {
    const cid = cidFromFtid(first.url);
    const urls = [cid ? `https://maps.google.com/?cid=${cid}&hl=en` : '', first.url.includes('q=') ? first.url.replace('maps.google.com/?', 'www.google.com/maps?') + '&hl=en' : ''].filter(Boolean);
    for (const u of urls) {
      try { const r = await get(u); coords = parseLocationText(r.url)?.location ?? coordsFromGoogleHtml(r.html); name ||= nameFromGoogle(r.url, r.html); if (coords) break; } catch { /* next */ }
    }
  }
  if (!coords) return null;
  return { id: `gm-${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`, name: name || 'Google Maps place', address: `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`, location: coords };
}

/** The app's native HTTP (no CORS): follows redirects, returns final URL + body. */
export async function nativeGet(url: string): Promise<{ url: string; html: string }> {
  const { CapacitorHttp } = await import('@capacitor/core');
  const r = await CapacitorHttp.get({ url, headers: { 'User-Agent': DESKTOP_UA, 'Accept-Language': 'en' }, responseType: 'text' as any, connectTimeout: 10000, readTimeout: 15000 });
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
  return { url: r.url || url, html: typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '') };
}
