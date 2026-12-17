import { describe, it, expect } from 'vitest';
import { mergeShops, score } from '../src/lib/ktm/google';
import type { KtmDealer } from '../src/lib/ktm/data';

const d = (id: string, name: string, lat: number, lng: number, x: Partial<KtmDealer> = {}): KtmDealer => ({ id, name, address: '', phone: '', tags: ['Service'], lat, lng, ...x });

describe('KTM shops', () => {
  it('merges the same shop from DPMC and Google (Google details win)', () => {
    const out = mergeShops([d('a', 'Duminda Motors', 6.0535, 80.221)], [d('g1', 'Duminda Motors Galle', 6.05351, 80.22101, { rating: 4.5, reviews: 40, phone: '0711' }), d('g2', 'EFI Bike House', 6.07, 80.23, { rating: 4.9, recommended: true })]);
    expect(out).toHaveLength(2);
    expect(out[0].rating).toBe(4.5);
  });
  it('ranks the recommended shop first, then stars weighted by review count', () => {
    const many = d('m', 'Many', 0, 0, { rating: 4.5, reviews: 300 });
    const few = d('f', 'Few', 0, 0, { rating: 5, reviews: 2 });
    const rec = d('r', 'EFI', 0, 0, { recommended: true });
    expect([few, many, rec].sort((a, b) => score(b) - score(a)).map((x) => x.id)).toEqual(['r', 'm', 'f']);
  });
});
