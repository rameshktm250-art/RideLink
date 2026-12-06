import { describe, it, expect } from 'vitest';
import { netQuality, linkLevel, offlineLevel, gpsLevel, packCovers } from '../src/lib/native/connectivity';

const T = 1_000_000;
const conn = (o: any = {}) => ({ link: 'cellular', online: true, samples: [], packs: [], offlineHitAt: 0, set() {}, ...o });
const ok = (ms: number, ago = 1000) => ({ t: T - ago, ok: true, ms });
const bad = (ago = 1000) => ({ t: T - ago, ok: false, ms: 0 });

describe('connection quality from real requests', () => {
  it('good, weak (slow or dropping), down', () => {
    expect(netQuality(conn({ samples: [ok(200), ok(300), ok(250)] }), T)).toBe('good');
    expect(netQuality(conn({ samples: [ok(3200), ok(4000), ok(2900)] }), T)).toBe('weak');
    expect(netQuality(conn({ samples: [ok(200), bad(), bad()] }), T)).toBe('weak');
    expect(netQuality(conn({ samples: [bad(), bad()] }), T)).toBe('down');
    expect(netQuality(conn({ online: false, samples: [ok(100)] }), T)).toBe('down');
  });
  it('old samples are forgotten', () => {
    expect(netQuality(conn({ samples: [bad(60_000), bad(60_000)] }), T)).toBe('idle');
  });
});

describe('Wi-Fi / mobile data icons follow the path iOS is using', () => {
  it('5G in use and good; Wi-Fi standby', () => {
    const c = conn({ link: 'cellular', samples: [ok(180)] });
    expect(linkLevel('cellular', c, T)).toBe('active');
    expect(linkLevel('wifi', c, T)).toBe('standby');
  });
  it('Wi-Fi in use but slow → weak; nothing → both off', () => {
    expect(linkLevel('wifi', conn({ link: 'wifi', samples: [ok(5000), ok(4000)] }), T)).toBe('weak');
    const none = conn({ link: 'none', online: false });
    expect(linkLevel('wifi', none, T)).toBe('off');
    expect(linkLevel('cellular', none, T)).toBe('off');
  });
});

describe('offline map icon', () => {
  const lk = { id: 'p', kind: 'country', name: 'Sri Lanka', center: { lat: 7.8, lng: 80.7 }, radiusKm: 0, maxZoom: 13, tiles: 1, bytes: 1, createdAt: 0, keys: [], complete: true } as any;
  const galle = { lat: 6.03, lng: 80.22 }, london = { lat: 51.5, lng: -0.1 };
  it('ready as backup where a saved pack covers you, in use when tiles come from the phone', () => {
    expect(packCovers(lk, galle)).toBe(true);
    expect(offlineLevel(galle, conn({ packs: [lk] }), T)).toBe('standby');
    expect(offlineLevel(galle, conn({ packs: [lk], offlineHitAt: T - 3000 }), T)).toBe('active');
    expect(offlineLevel(london, conn({ packs: [lk] }), T)).toBe('off');
    expect(offlineLevel(galle, conn({ packs: [{ ...lk, complete: false }] }), T)).toBe('off');
  });
});

describe('GPS is "active" only with a real, fresh, accurate fix', () => {
  const p = { lat: 6, lng: 80 };
  it('levels', () => {
    expect(gpsLevel({ position: p, accuracy: 6, gpsError: null, lastFixAt: T - 1000 }, T)).toBe('active');
    expect(gpsLevel({ position: p, accuracy: 65, gpsError: null, lastFixAt: T - 1000 }, T)).toBe('weak');      // Wi-Fi/cell-tower estimate
    expect(gpsLevel({ position: p, accuracy: 6, gpsError: null, lastFixAt: T - 30_000 }, T)).toBe('searching'); // stale
    expect(gpsLevel({ position: null, accuracy: null, gpsError: null, lastFixAt: 0 }, T)).toBe('searching');
    expect(gpsLevel({ position: null, accuracy: null, gpsError: 'Location permission denied.', lastFixAt: 0 }, T)).toBe('denied');
  });
});
