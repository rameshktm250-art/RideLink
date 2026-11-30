import { describe, expect, it } from 'vitest';
import { bearing, cumulativeDistances, decodePolyline, destination, encodePolyline, haversine, pointAtDistance, projectOnPath } from '../src/lib/geo';

describe('geo', () => {
  it('decodes the canonical Google polyline example', () => {
    const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(pts).toHaveLength(3);
    expect(pts[0].lat).toBeCloseTo(38.5, 5); expect(pts[0].lng).toBeCloseTo(-120.2, 5);
    expect(pts[2].lat).toBeCloseTo(43.252, 5); expect(pts[2].lng).toBeCloseTo(-126.453, 5);
  });
  it('round-trips encode/decode', () => {
    const p = [{ lat: 6.0268, lng: 80.217 }, { lat: 6.03, lng: 80.22 }, { lat: 6.04, lng: 80.2 }];
    const back = decodePolyline(encodePolyline(p));
    back.forEach((b, i) => { expect(b.lat).toBeCloseTo(p[i].lat, 5); expect(b.lng).toBeCloseTo(p[i].lng, 5); });
  });
  it('haversine and destination agree', () => {
    const a = { lat: 6.03, lng: 80.21 };
    const b = destination(a, 73, 1234);
    expect(haversine(a, b)).toBeCloseTo(1234, 0);
    expect(bearing(a, b)).toBeCloseTo(73, 0);
  });
  it('projects a point onto a path and reports lateral offset', () => {
    const a = { lat: 6.03, lng: 80.21 };
    const b = destination(a, 90, 1000);
    const path = [a, b];
    const cum = cumulativeDistances(path);
    const mid = destination(a, 90, 400);
    const off = destination(mid, 0, 30);
    const p = projectOnPath(path, cum, off);
    expect(p.along).toBeCloseTo(400, 0);
    expect(p.offRoute).toBeCloseTo(30, 0);
    expect(haversine(pointAtDistance(path, cum, 400), mid)).toBeLessThan(0.5);
  });
});
