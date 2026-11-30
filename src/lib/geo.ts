export interface LatLng { lat: number; lng: number }

const R = 6371008.8; // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Point `dist` metres from `a` along `brg` degrees. */
export function destination(a: LatLng, brg: number, dist: number): LatLng {
  const d = dist / R;
  const t = rad(brg);
  const lat1 = rad(a.lat);
  const lng1 = rad(a.lng);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(t));
  const lng2 =
    lng1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lng: deg(lng2) };
}

/** Decode a Google encoded polyline (precision 5). */
/** Google uses precision 5; Valhalla (OpenStreetMap routing) uses 6. */
export function decodePolyline(str: string, precision = 5): LatLng[] {
  const f = 10 ** precision;
  const out: LatLng[] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const axis of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta; else lng += delta;
    }
    out.push({ lat: lat / f, lng: lng / f });
  }
  return out;
}

export function encodePolyline(points: LatLng[], precision = 5): string {
  const f = 10 ** precision;
  let lastLat = 0, lastLng = 0, out = '';
  const enc = (v: number) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
    return s + String.fromCharCode(v + 63);
  };
  for (const p of points) {
    const la = Math.round(p.lat * f), ln = Math.round(p.lng * f);
    out += enc(la - lastLat) + enc(ln - lastLng);
    lastLat = la; lastLng = ln;
  }
  return out;
}

export interface Projection {
  /** metres from route start to the projected point */
  along: number;
  /** perpendicular distance from the position to the route, metres */
  offRoute: number;
  segment: number;
  point: LatLng;
}

/** Local equirectangular projection around `origin` — accurate to well under a metre at city scale. */
function toXY(p: LatLng, origin: LatLng) {
  return { x: rad(p.lng - origin.lng) * Math.cos(rad(origin.lat)) * R, y: rad(p.lat - origin.lat) * R };
}

export function cumulativeDistances(path: LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + haversine(path[i - 1], path[i]));
  return out;
}

/**
 * Snap `pos` to the polyline. `hintAlong` lets us prefer the part of the route near our previous progress
 * (so loops/out-and-backs don't make us jump); `window` is how far back/forward from the hint we search.
 */
export function projectOnPath(
  path: LatLng[],
  cum: number[],
  pos: LatLng,
  hintAlong = 0,
  window = Infinity,
): Projection {
  let best: Projection = { along: 0, offRoute: Infinity, segment: 0, point: path[0] };
  for (let i = 0; i < path.length - 1; i++) {
    if (cum[i + 1] < hintAlong - window || cum[i] > hintAlong + window) continue;
    const a = toXY(path[i], pos), b = toXY(path[i + 1], pos);
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : (-a.x * dx - a.y * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + t * dx, py = a.y + t * dy;
    const d = Math.hypot(px, py);
    if (d < best.offRoute) {
      const segLen = cum[i + 1] - cum[i];
      best = {
        along: cum[i] + t * segLen,
        offRoute: d,
        segment: i,
        point: {
          lat: path[i].lat + (path[i + 1].lat - path[i].lat) * t,
          lng: path[i].lng + (path[i + 1].lng - path[i].lng) * t,
        },
      };
    }
  }
  return best;
}

export function pointAtDistance(path: LatLng[], cum: number[], d: number): LatLng {
  if (d <= 0) return path[0];
  const total = cum[cum.length - 1];
  if (d >= total) return path[path.length - 1];
  let i = 1;
  while (cum[i] < d) i++;
  const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  return {
    lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * t,
    lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * t,
  };
}
