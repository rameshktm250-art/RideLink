import { describe, it, expect } from 'vitest';
import { tripToGpx } from '../src/lib/gpx';
import type { Trip } from '../src/lib/data/types';

const trip = (track: Trip['track']): Trip => ({ id: 't', startedAt: Date.UTC(2027, 0, 1, 6, 0, 0), endedAt: 0, destName: 'Galle <Fort> & more', distanceKm: 1, durationS: 60, avgSpeedKmh: 40, maxSpeedKmh: 60, track });
describe('tripToGpx', () => {
  it('writes a valid track with escaped names and times', () => {
    const g = tripToGpx(trip([[6.03, 80.21, 0, 36], [6.031, 80.212, 30, 72]]))!;
    expect(g).toContain('<trkpt lat="6.030000" lon="80.210000">');
    expect(g).toContain('<time>2027-01-01T06:00:30.000Z</time>');
    expect(g).toContain('<speed>20.00</speed>');
    expect(g).toContain('Galle &lt;Fort&gt; &amp; more');
  });
  it('returns null without a track', () => { expect(tripToGpx(trip(undefined))).toBeNull(); expect(tripToGpx(trip([[1, 1, 0, 0]]))).toBeNull(); });
});
