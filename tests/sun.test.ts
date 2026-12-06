import { it, expect } from 'vitest';
import { sunTimes, resolveDark } from '../src/lib/sun';
it('sunrise / sunset in Colombo are about 6:10 and 17:50 in December', () => {
  const t = sunTimes(new Date('2026-12-06T06:00:00Z'), 6.93, 79.85);
  const local = (ms: number) => { const d = new Date(ms + 5.5 * 3600e3); return d.getUTCHours() + d.getUTCMinutes() / 60; };
  expect(local(t.rise)).toBeGreaterThan(5.9); expect(local(t.rise)).toBeLessThan(6.4);
  expect(local(t.set)).toBeGreaterThan(17.6); expect(local(t.set)).toBeLessThan(18.1);
});
it('auto theme is dark at night, light at noon; manual choices win', () => {
  expect(resolveDark('auto', Date.parse('2026-12-06T16:30:00Z'))).toBe(true);   // 22:00 Colombo
  expect(resolveDark('auto', Date.parse('2026-12-06T06:30:00Z'))).toBe(false);  // 12:00 Colombo
  expect(resolveDark('light', Date.parse('2026-12-06T16:30:00Z'))).toBe(false);
  expect(resolveDark('dark', Date.parse('2026-12-06T06:30:00Z'))).toBe(true);
});
