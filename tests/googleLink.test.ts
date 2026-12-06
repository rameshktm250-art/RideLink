import { describe, it, expect } from 'vitest';
import { resolveGoogleLink, coordsFromGoogleHtml, cidFromFtid, nameFromGoogle, isGoogleMapsLink } from '../src/lib/maps/googleLink';

const SHORT = 'https://maps.app.goo.gl/L6X397uHxFsYJRp58?g_st=ic';
const RESOLVED = 'https://maps.google.com/?q=EFI+BIKE+HOUSE,+Badalkumbura&ftid=0x3ae4c1a2b3c4d5e6:0x1a2b3c4d5e6f7081&entry=gps&g_st=ic';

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
