import { describe, it, expect } from 'vitest';
import data from '../src/lib/ktm/ktm-lk.json';

describe('KTM Lanka data', () => {
  it('has DPMC models with prices and photos', () => {
    expect(data.bikes.length).toBeGreaterThan(0);
    for (const b of data.bikes) { expect(b.price).toBeGreaterThan(100000); expect(b.image).toMatch(/^https:\/\//); expect(b.id).toMatch(/^[a-z0-9-]+$/); }
  });
  it('has dealers inside Sri Lanka with a phone number', () => {
    for (const d of data.dealers) { expect(d.lat).toBeGreaterThan(5.8); expect(d.lat).toBeLessThan(9.9); expect(d.lng).toBeGreaterThan(79.5); expect(d.lng).toBeLessThan(82); expect(d.phone).toMatch(/^0\d{9}$/); }
  });
});
