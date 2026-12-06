import { describe, it, expect } from 'vitest';
import { resolveGoogleLink, coordsFromGoogleHtml, cidFromFtid, nameFromGoogle, isGoogleMapsLink } from '../src/lib/maps/googleLink';

const SHORT = 'https://maps.app.goo.gl/L6X397uHxFsYJRp58?g_st=ic';
const RESOLVED = 'https://maps.google.com/?q=EFI+BIKE+HOUSE,+Badalkumbura&ftid=0xfae4c1a2b3c4d5e6:0x1a2b3c4d5e6f7081&entry=gps&g_st=ic';

describe('Google Maps links', () => {
  it('recognises share links and normal links', () => {
    expect(isGoogleMapsLink(SHORT)).toBe(true);
    expect(isGoogleMapsLink('https://goo.gl/maps/abc')).toBe(true);
    expect(isGoogleMapsLink('https://www.google.com/maps/place/X/@6.9,81.2,17z')).toBe(true);
    expect(isGoogleMapsLink('https://maps.google.com/?q=x')).toBe(true);
    expect(isGoogleMapsLink('EFI bike house')).toBe(false);
  });
  it('reads coordinates from a place page (static-map image, data blob, viewport)', () => {
    expect(coordsFromGoogleHtml('<meta content="https://maps.google.com/maps/api/staticmap?center=6.8771234%2C81.2412345&amp;zoom=17" property="og:image">')).toEqual({ lat: 6.8771234, lng: 81.2412345 });
    expect(coordsFromGoogleHtml('xx[null,null,6.8771234,81.2412345]xx')).toEqual({ lat: 6.8771234, lng: 81.2412345 });
    expect(coordsFromGoogleHtml('window.APP_INITIALIZATION_STATE=[[[3093.7,81.2412,6.8771],[0,0,0]')).toEqual({ lat: 6.8771, lng: 81.2412 });
    expect(coordsFromGoogleHtml('nothing here')).toBeNull();
  });
  it('gets the name and customer id', () => {
    expect(nameFromGoogle(RESOLVED)).toBe('EFI BIKE HOUSE');
    expect(cidFromFtid(RESOLVED)).toBe(BigInt('0x1a2b3c4d5e6f7081').toString());
  });
  it('iPhone share link without coordinates → reads them from the page', async () => {
    const get = async (u: string) => (u === SHORT ? { url: RESOLVED, html: '<html><meta content="https://maps.google.com/maps/api/staticmap?center=6.8771234%2C81.2412345&amp;zoom=17" property="og:image"></html>' } : { url: u, html: '' });
    const p = await resolveGoogleLink(SHORT, get);
    expect(p).toMatchObject({ name: 'EFI BIKE HOUSE', location: { lat: 6.8771234, lng: 81.2412345 } });
  });
  it('falls back to the cid page when the first page has no coordinates', async () => {
    const seen: string[] = [];
    const get = async (u: string) => { seen.push(u); return u === SHORT ? { url: RESOLVED, html: '<html>loading</html>' } : u.includes('cid=') ? { url: 'https://www.google.com/maps/place/EFI+BIKE+HOUSE/@6.87,81.24,17z/data=!3d6.8771!4d81.2412', html: '' } : { url: u, html: '' }; };
    const p = await resolveGoogleLink(SHORT, get);
    expect(seen.some((u) => u.includes('cid='))).toBe(true);
    expect(p?.location).toEqual({ lat: 6.8771, lng: 81.2412 });
    expect(p?.name).toBe('EFI BIKE HOUSE');
  });
  it('dropped-pin links resolve straight from the URL', async () => {
    const p = await resolveGoogleLink('https://maps.app.goo.gl/x', async () => ({ url: 'https://maps.google.com/?q=6.877123,81.241234&g_st=ic', html: '' }));
    expect(p?.location).toEqual({ lat: 6.877123, lng: 81.241234 });
  });
  it('returns null (honest failure) when nothing can be found', async () => {
    expect(await resolveGoogleLink(SHORT, async (u) => ({ url: u === SHORT ? RESOLVED : u, html: '' }))).toBeNull();
  });
});

import { s2CellToLatLng, coordsFromPlaceId } from '../src/lib/maps/googleLink';
describe('Google place id → coordinates', () => {
  it('decodes the S2 cell in a place id (Empire State Building)', () => {
    const c = s2CellToLatLng('89c259a9b3117469')!;
    expect(c.lat).toBeCloseTo(40.74807, 4); expect(c.lng).toBeCloseTo(-73.98496, 4);
  });
  it('decodes a Sri Lankan place (Badalkumbura)', () => {
    const c = s2CellToLatLng('0x3ae45ca65f1004c3')!;
    expect(c.lat).toBeCloseTo(6.85424, 4); expect(c.lng).toBeCloseTo(81.24797, 4);
  });
  it('finds the id inside an iPhone share redirect, even URL-encoded in a consent page', () => {
    expect(coordsFromPlaceId('https://maps.google.com/?q=EFI+BIKE+HOUSE,+Badalkumbura&ftid=0x3ae45ca65f1004c3:0x9d1c2b3a4f5e6d7c&entry=gps')!.lat).toBeCloseTo(6.85424, 4);
    expect(coordsFromPlaceId('https://consent.google.com/m?continue=https%3A%2F%2Fmaps.google.com%2F%3Fq%3DEFI%26ftid%3D0x3ae45ca65f1004c3%3A0x9d1c2b3a4f5e6d7c')!.lng).toBeCloseTo(81.24797, 4);
  });
  it('a pasted share link resolves with only the redirect (no page data needed)', async () => {
    const get = async () => ({ url: 'https://maps.google.com/?q=EFI+BIKE+HOUSE,+Badalkumbura&ftid=0x3ae45ca65f1004c3:0x9d1c2b3a4f5e6d7c&entry=gps&g_st=ic', html: '<html></html>' });
    const p = (await resolveGoogleLink('https://maps.app.goo.gl/L6X397uHxFsYJRp58?g_st=ic', get))!;
    expect(p.name).toBe('EFI BIKE HOUSE'); expect(p.location.lat).toBeCloseTo(6.85424, 4);
  });
});
