import { describe, it, expect } from 'vitest';
import { resolveGoogleLink, coordsFromGoogleHtml, cidFromFtid, nameFromGoogle, isGoogleMapsLink, s2CellToLatLng, coordsFromPlaceId, placeFromUrl, IPHONE_UA, type Get, type HttpResult } from '../src/lib/maps/googleLink';

/*
 * Fixtures captured on 2026-12-06 from a real iPhone share link, fetched from GitHub's macOS runner
 * with URLSession (what CapacitorHttp uses on iOS) and with curl.
 */
const SHORT = 'https://maps.app.goo.gl/L6X397uHxFsYJRp58?g_st=ic';
const HOP1 = 'https://maps.google.com?q=Gunawardhana+House,+90/8+B+Anagarika+Dharmapala+Mawatha,+Galle+80000&ftid=0x3ae173bac119c8f1:0x7237e48e3c8c871c&entry=gps&shh=CAE&lucs=,94231188,100821559&g_ep=CAISEjI2LjQ4LjAuMDI3NzI5NTkzMBgAIIgnKk0sOTQyMzExODgsMTAwODIxNTU5LDQ3MDcxNzA0LDk0MjE4NjQxLDEwMDg0OTA5NSwxMDA4Mzg4NzcsMTIxODE2NDYxLDEwMDc5ODc5N0ICTEs%3D&skid=4e8445fb-9a7d-4426-b96b-d59772b1befe&g_st=ic';
const FINAL = HOP1.replace('https://maps.google.com?', 'https://www.google.com/maps?');
const INTERSTITIAL = '<!doctype html><html lang="en-US" dir="ltr"><head><base href="https://maps.app.goo.gl/"><link rel="canonical" href="https://maps.app.goo.gl/L6X397uHxFsYJRp58">';
// the full place page also carries the map view around the *viewer* (here Chicago) — must never be used
const PAGE = '<html itemscope itemtype="http://schema.org/Place"><meta content="https://maps.google.com/maps/api/staticmap?center=41.6162385%2C-87.82670645&amp;zoom=6" property="og:image"><script>APP_INITIALIZATION_STATE=[[[6108830.8,-87.82670645,41.6162385]]]; x="0x3ae173bac119c8f1:0x7237e48e3c8c871c"</script>';
const GALLE = { lat: 6.0337, lng: 80.2194 };

/** Simulates Google exactly as observed: desktop Safari gets an interstitial, iPhone/curl get redirects. */
const google = (opts: { offline?: boolean; stripFtid?: boolean } = {}) => {
  const log: string[] = [];
  const get: Get = async (url, o = {}) => {
    log.push(`${o.follow === false ? 'hop' : 'follow'} ${url.slice(8, 30)} ${String(o.ua).slice(0, 10)}`);
    if (opts.offline) throw new Error('The Internet connection appears to be offline.');
    const hop1 = opts.stripFtid ? HOP1.replace(/&ftid=[^&]+/, '') : HOP1;
    const desktop = /Macintosh/.test(String(o.ua));
    if (url === SHORT) {
      if (desktop) return { status: 200, url: SHORT, html: INTERSTITIAL };
      if (o.follow === false) return { status: 302, url: SHORT, html: '', location: hop1 };
      return { status: 200, url: hop1.replace('maps.google.com?', 'www.google.com/maps?'), html: opts.stripFtid ? PAGE.replace(/0x3ae1[^"]+/, '') : PAGE };
    }
    if (o.follow === false) return { status: 302, url, html: '', location: url.replace('maps.google.com?', 'www.google.com/maps?') };
    return { status: 200, url, html: PAGE } as HttpResult;
  };
  return { get, log };
};

describe('Google Maps links (real iPhone share link)', () => {
  it('recognises share links and normal links', () => {
    expect(isGoogleMapsLink(SHORT)).toBe(true);
    expect(isGoogleMapsLink('https://maps.app.goo.gl/Vf58BCRHEkE8?g_st=ic')).toBe(true);
    expect(isGoogleMapsLink('https://www.google.com/maps/place/X/@6.1,80.2,17z')).toBe(true);
    expect(isGoogleMapsLink('https://example.com/maps')).toBe(false);
  });

  it('resolves from the FIRST redirect header — no page download, correct place in Galle', async () => {
    const g = google();
    const p = (await resolveGoogleLink(SHORT, g.get))!;
    expect(p.name).toBe('Gunawardhana House');
    expect(p.address).toBe('90/8 B Anagarika Dharmapala Mawatha, Galle 80000');
    expect(p.location.lat).toBeCloseTo(GALLE.lat, 3);
    expect(p.location.lng).toBeCloseTo(GALLE.lng, 3);
    expect(g.log).toHaveLength(1); expect(g.log[0]).toMatch(/^hop maps\.app\.goo\.gl/); // one tiny request
    expect(IPHONE_UA).toMatch(/iPhone/);
  });

  it('copied text with words around the link and a double g_st=ic still works', async () => {
    const p = (await resolveGoogleLink(`Gunawardhana House\n${SHORT}&g_st=ic  `, google().get))!;
    expect(p.location.lat).toBeCloseTo(GALLE.lat, 3);
  });

  it('never uses the viewer-centred map view (Chicago) from the page', () => {
    expect(coordsFromGoogleHtml(PAGE)).toBeNull();
    expect(coordsFromPlaceId(PAGE)!.lat).toBeCloseTo(GALLE.lat, 3);
  });

  it('long links resolve with no network at all', () => {
    expect(placeFromUrl(FINAL)!.location.lng).toBeCloseTo(GALLE.lng, 3);
    expect(placeFromUrl('https://www.google.com/maps/place/EFI/@6.85,81.24,17z/data=!3m1!4b1!4m6!3m5!1s0x3ae45ca65f1004c3:0x9d!8m2!3d6.85424!4d81.24797')!.location)
      .toEqual({ lat: 6.85424, lng: 81.24797 });
  });

  it('if Google ever drops the place id, looks the place up by the name + address in the link', async () => {
    let asked = '';
    const p = (await resolveGoogleLink(SHORT, google({ stripFtid: true }).get, async (q) => { asked = q; return { id: 'g', name: 'x', address: 'Galle', location: { lat: 6.034, lng: 80.219 } }; }))!;
    expect(asked).toBe('Gunawardhana House, 90/8 B Anagarika Dharmapala Mawatha, Galle 80000');
    expect(p.name).toBe('Gunawardhana House');
    expect(p.location.lat).toBeCloseTo(6.034, 3);
  });

  it('offline: a clear "offline" error with the technical detail', async () => {
    await expect(resolveGoogleLink(SHORT, google({ offline: true }).get)).rejects.toMatchObject({ message: 'offline' });
  });

  it('gets the name and customer id', () => {
    expect(nameFromGoogle(FINAL)).toBe('Gunawardhana House');
    expect(cidFromFtid(FINAL)).toBe(BigInt('0x7237e48e3c8c871c').toString());
  });
});

describe('Google place id → coordinates', () => {
  it('decodes the S2 cell in a place id (Empire State Building)', () => {
    const c = s2CellToLatLng('89c259a9b3117469')!;
    expect(c.lat).toBeCloseTo(40.74807, 4); expect(c.lng).toBeCloseTo(-73.98496, 4);
  });
  it('decodes Sri Lankan places (Galle share link, Badalkumbura)', () => {
    expect(s2CellToLatLng('3ae173bac119c8f1')!.lat).toBeCloseTo(6.033662, 5);   // checked against the s2sphere library
    expect(s2CellToLatLng('3ae173bac119c8f1')!.lng).toBeCloseTo(80.219370, 5);
    expect(s2CellToLatLng('0x3ae45ca65f1004c3')!.lat).toBeCloseTo(6.85424, 4);
  });
  it('finds the id even URL-encoded inside a consent redirect', () => {
    expect(coordsFromPlaceId('https://consent.google.com/m?continue=https%3A%2F%2Fmaps.google.com%2F%3Fq%3DEFI%26ftid%3D0x3ae45ca65f1004c3%3A0x9d1c2b3a4f5e6d7c')!.lng).toBeCloseTo(81.24797, 4);
  });
});
