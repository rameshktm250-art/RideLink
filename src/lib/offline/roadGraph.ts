/**
 * Offline motorcycle routing on the phone, from the Sri Lanka road network built by tools/build_roads.py.
 * Pure functions (no DOM), so it runs inside a Web Worker and in tests.
 */
import type { LatLng } from '../geo';
import type { Maneuver, RouteStep } from '../nav/types';

export interface Graph {
  nV: number; nE: number;
  vLat: Int32Array; vLon: Int32Array;
  eA: Uint32Array; eB: Uint32Array; eLen: Float32Array; eName: Uint32Array; eGeo: Uint32Array;
  gLat: Int32Array; gLon: Int32Array;
  eSpd: Uint8Array; eFlags: Uint8Array;
  names: string[];
  /** adjacency (CSR): for vertex v, half-edges adj[off[v] .. off[v+1]); value = edge*2 + (1 if travelling B->A) */
  off: Uint32Array; adj: Uint32Array;
  /** spatial grid of edges */
  grid: Map<number, number[]>;
}

const NONE = 0xffffffff;
const CELL = 0.01; // degrees (~1.1 km)
const cellKey = (lat: number, lon: number) => Math.floor(lat / CELL) * 100000 + Math.floor(lon / CELL);

export function parseGraph(buf: ArrayBuffer): Graph {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'LKR1') throw new Error('Not an offline road file');
  const [nV, nE, nG, nN, nB] = [4, 8, 12, 16, 20].map((o) => dv.getUint32(o, true));
  let p = 24;
  const i32 = (n: number) => { const a = new Int32Array(buf, p, n); p += n * 4; return a; };
  const u32 = (n: number) => { const a = new Uint32Array(buf, p, n); p += n * 4; return a; };
  const vLat = i32(nV), vLon = i32(nV);
  const eA = u32(nE), eB = u32(nE);
  const eLen = new Float32Array(buf, p, nE); p += nE * 4;
  const eName = u32(nE), eGeo = u32(nE + 1);
  const gLat = i32(nG), gLon = i32(nG);
  const nameOff = u32(nN + 1);
  const eSpd = new Uint8Array(buf, p, nE); p += nE;
  const eFlags = new Uint8Array(buf, p, nE); p += nE;
  p += (4 - ((nE * 2) % 4)) % 4;
  const bytes = new Uint8Array(buf, p, nB);
  const dec = new TextDecoder();
  const names: string[] = new Array(nN);
  for (let i = 0; i < nN; i++) names[i] = dec.decode(bytes.subarray(nameOff[i], nameOff[i + 1]));

  // adjacency: every edge usable A->B; B->A unless one-way
  const deg = new Uint32Array(nV + 1);
  for (let e = 0; e < nE; e++) { deg[eA[e]]++; if (!(eFlags[e] & 1)) deg[eB[e]]++; }
  const off = new Uint32Array(nV + 1);
  for (let v = 0; v < nV; v++) off[v + 1] = off[v] + deg[v];
  const fill = off.slice(0, nV);
  const adj = new Uint32Array(off[nV]);
  for (let e = 0; e < nE; e++) { adj[fill[eA[e]]++] = e * 2; if (!(eFlags[e] & 1)) adj[fill[eB[e]]++] = e * 2 + 1; }

  const g: Graph = { nV, nE, vLat, vLon, eA, eB, eLen, eName, eGeo, gLat, gLon, eSpd, eFlags, names, off, adj, grid: new Map() };
  for (let e = 0; e < nE; e++) {
    const seen = new Set<number>();
    for (const [la, lo] of edgePts(g, e)) seen.add(cellKey(la, lo));
    for (const k of seen) { let l = g.grid.get(k); if (!l) g.grid.set(k, (l = [])); l.push(e); }
  }
  return g;
}

/** points of edge e from A to B, as [lat, lon] */
export function edgePts(g: Graph, e: number): [number, number][] {
  const out: [number, number][] = [[g.vLat[g.eA[e]] / 1e6, g.vLon[g.eA[e]] / 1e6]];
  for (let k = g.eGeo[e]; k < g.eGeo[e + 1]; k++) out.push([g.gLat[k] / 1e6, g.gLon[k] / 1e6]);
  out.push([g.vLat[g.eB[e]] / 1e6, g.vLon[g.eB[e]] / 1e6]);
  return out;
}

function metres(a: [number, number], b: [number, number]) {
  const R = 6371008.8, r = Math.PI / 180;
  const dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const s = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
function bearing(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180;
  const y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}

interface Snap { e: number; t: number; /** metres from A */ along: number; pt: [number, number]; dist: number; seg: number }

/** nearest drivable edge to a point (searches outwards up to ~3 km) */
export function snap(g: Graph, p: LatLng): Snap | null {
  let best: Snap | null = null;
  const k = Math.cos((p.lat * Math.PI) / 180);
  for (let ring = 0; ring <= 3 && !best; ring++) {
    const cy = Math.floor(p.lat / CELL), cx = Math.floor(p.lng / CELL);
    for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
      for (const e of g.grid.get((cy + dy) * 100000 + (cx + dx)) ?? []) {
        const pts = edgePts(g, e);
        let acc = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p.lng * k, py = p.lat;
          const L = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = L ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L)) : 0;
          const q: [number, number] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
          const d = metres(q, [p.lat, p.lng]);
          const segLen = metres(a, b);
          if (!best || d < best.dist) best = { e, t, seg: i, along: acc + t * segLen, pt: q, dist: d };
          acc += segLen;
        }
      }
    }
  }
  return best;
}

const cost = (g: Graph, e: number) => g.eLen[e] / (g.eSpd[e] / 3.6); // seconds
const MAXV = 60 / 3.6;

class Heap {
  k: number[] = []; v: number[] = [];
  push(key: number, val: number) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop(): number {
    const k = this.k, v = this.v, top = v[0], lk = k.pop()!, lv = v.pop()!, n = k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
  get size() { return this.k.length; }
}

export interface Leg { /** half-edges in order (edge*2 + dir) */ hes: number[]; from: Snap; to: Snap }

/** A* from one snapped point to another; returns the half-edges between them */
export function search(g: Graph, from: Snap, to: Snap): number[] | null {
  if (from.e === to.e) {
    const one = g.eFlags[from.e] & 1;
    if (to.along >= from.along || !one) return []; // same road piece: straight along it
  }
  const dist = new Float64Array(g.nV).fill(Infinity);
  const via = new Uint32Array(g.nV).fill(NONE);
  const goal: [number, number] = to.pt;
  const h = (v: number) => metres([g.vLat[v] / 1e6, g.vLon[v] / 1e6], goal) / MAXV;
  const heap = new Heap();
  const fe = from.e, fLen = g.eLen[fe], fSec = cost(g, fe);
  // leave the start piece of road towards B, or towards A if two-way
  const startB = ((fLen - from.along) / fLen || 0) * fSec;
  dist[g.eB[fe]] = startB; heap.push(startB + h(g.eB[fe]), g.eB[fe]); via[g.eB[fe]] = NONE - 1;
  if (!(g.eFlags[fe] & 1)) {
    const sA = (from.along / fLen || 0) * fSec;
    if (sA < dist[g.eA[fe]]) { dist[g.eA[fe]] = sA; heap.push(sA + h(g.eA[fe]), g.eA[fe]); via[g.eA[fe]] = NONE - 2; }
  }
  const te = to.e, tLen = g.eLen[te], tSec = cost(g, te);
  const endA = (to.along / tLen || 0) * tSec; // reach the target piece from A
  const endB = g.eFlags[te] & 1 ? Infinity : ((tLen - to.along) / tLen || 0) * tSec;
  let best = Infinity, bestV = NONE;
  const done = new Uint8Array(g.nV);
  while (heap.size) {
    const v = heap.pop();
    if (done[v]) continue; done[v] = 1;
    const dv = dist[v];
    if (dv + h(v) >= best) break;
    if (v === g.eA[te] && dv + endA < best) { best = dv + endA; bestV = v; }
    if (v === g.eB[te] && dv + endB < best) { best = dv + endB; bestV = v; }
    for (let i = g.off[v]; i < g.off[v + 1]; i++) {
      const he = g.adj[i], e = he >> 1, w = he & 1 ? g.eA[e] : g.eB[e];
      const nd = dv + cost(g, e);
      if (nd < dist[w]) { dist[w] = nd; via[w] = he; heap.push(nd + h(w), w); }
    }
  }
  if (bestV === NONE) return null;
  const hes: number[] = [];
  let v = bestV;
  while (via[v] < NONE - 2) { const he = via[v]; hes.push(he); const e = he >> 1; v = he & 1 ? g.eB[e] : g.eA[e]; }
  hes.reverse();
  // remember how we left the start piece and entered the target piece
  (hes as any).startToB = via[v] === NONE - 1;
  (hes as any).endFromA = bestV === g.eA[te];
  return hes;
}

const turnOf = (delta: number): Maneuver => {
  const a = Math.abs(delta), right = delta > 0;
  if (a < 25) return 'STRAIGHT';
  if (a < 50) return right ? 'TURN_SLIGHT_RIGHT' : 'TURN_SLIGHT_LEFT';
  if (a < 125) return right ? 'TURN_RIGHT' : 'TURN_LEFT';
  if (a < 165) return right ? 'TURN_SHARP_RIGHT' : 'TURN_SHARP_LEFT';
  return right ? 'UTURN_RIGHT' : 'UTURN_LEFT';
};
const WORD: Partial<Record<Maneuver, string>> = {
  TURN_LEFT: 'Turn left', TURN_RIGHT: 'Turn right', TURN_SLIGHT_LEFT: 'Bear left', TURN_SLIGHT_RIGHT: 'Bear right',
  TURN_SHARP_LEFT: 'Turn sharp left', TURN_SHARP_RIGHT: 'Turn sharp right', UTURN_LEFT: 'Make a U-turn', UTURN_RIGHT: 'Make a U-turn',
  STRAIGHT: 'Continue', NAME_CHANGE: 'Continue',
};
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];

export interface OfflineRoute { path: LatLng[]; steps: RouteStep[]; distanceM: number; durationS: number; roads: string[] }

/** Route through points (start, stops…, destination). Null if any piece can't be reached. */
export function routeThrough(g: Graph, pts: LatLng[]): OfflineRoute | null {
  const snaps = pts.map((p) => snap(g, p));
  if (snaps.some((s) => !s)) return null;
  // pieces: [edge, dir(0 A->B / 1 B->A), fromAlong, toAlong]
  const pieces: { e: number; rev: boolean; a: number; b: number }[] = [];
  let durationS = 0;
  for (let i = 0; i < snaps.length - 1; i++) {
    const s = snaps[i]!, t = snaps[i + 1]!;
    const hes = search(g, s, t);
    if (!hes) return null;
    if (!hes.length && s.e === t.e && (hes as any).startToB === undefined) {
      const rev = t.along < s.along;
      pieces.push({ e: s.e, rev, a: s.along, b: t.along });
      durationS += (Math.abs(t.along - s.along) / g.eLen[s.e]) * cost(g, s.e);
      continue;
    }
    const toB = (hes as any).startToB !== false;
    pieces.push({ e: s.e, rev: !toB, a: s.along, b: toB ? g.eLen[s.e] : 0 });
    durationS += (Math.abs((toB ? g.eLen[s.e] : 0) - s.along) / g.eLen[s.e]) * cost(g, s.e);
    for (const he of hes) { const e = he >> 1; pieces.push({ e, rev: !!(he & 1), a: he & 1 ? g.eLen[e] : 0, b: he & 1 ? 0 : g.eLen[e] }); durationS += cost(g, e); }
    const fromA = (hes as any).endFromA !== false;
    pieces.push({ e: t.e, rev: !fromA, a: fromA ? 0 : g.eLen[t.e], b: t.along });
    durationS += (Math.abs(t.along - (fromA ? 0 : g.eLen[t.e])) / g.eLen[t.e]) * cost(g, t.e);
  }

  // geometry, and where each piece starts along the route
  const path: LatLng[] = [];
  const startAt: number[] = [];
  let total = 0;
  const push = (q: [number, number]) => {
    const last = path[path.length - 1];
    if (last) { const d = metres([last.lat, last.lng], q); if (d < 0.3) return; total += d; }
    path.push({ lat: q[0], lng: q[1] });
  };
  for (const pc of pieces) {
    startAt.push(total);
    const pts = edgePts(g, pc.e);
    // slice the piece between along a and b
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + metres(pts[i - 1], pts[i]));
    const lo = Math.min(pc.a, pc.b), hi = Math.max(pc.a, pc.b);
    const at = (d: number): [number, number] => {
      for (let i = 1; i < pts.length; i++) if (cum[i] >= d) { const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [pts[i - 1][0] + f * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + f * (pts[i][1] - pts[i - 1][1])]; }
      return pts[pts.length - 1];
    };
    const seg: [number, number][] = [at(lo)];
    for (let i = 1; i < pts.length - 1; i++) if (cum[i] > lo && cum[i] < hi) seg.push(pts[i]);
    seg.push(at(hi));
    if (pc.rev) seg.reverse();
    for (const q of seg) push(q);
  }

  // steps: a new step where the road turns or changes name
  const nameOf = (e: number) => (g.eName[e] === NONE ? '' : g.names[g.eName[e]]);
  const headOut = (pc: (typeof pieces)[0]) => { const p = edgePts(g, pc.e); return pc.rev ? bearing(p[p.length - 1], p[p.length - 2]) : bearing(p[0], p[1]); };
  const headIn = (pc: (typeof pieces)[0]) => { const p = edgePts(g, pc.e); return pc.rev ? bearing(p[1], p[0]) : bearing(p[p.length - 2], p[p.length - 1]); };
  const steps: RouteStep[] = [{ maneuver: 'DEPART', instruction: nameOf(pieces[0].e) ? `Head along ${nameOf(pieces[0].e)}` : 'Head off', roadName: nameOf(pieces[0].e), distanceM: 0, durationS: 0, startAlongM: 0, endAlongM: 0 }];
  const roads: string[] = [];
  for (let i = 1; i < pieces.length; i++) {
    const prev = pieces[i - 1], cur = pieces[i];
    if (prev.e === cur.e) continue;
    const name = nameOf(cur.e), prevName = nameOf(prev.e);
    const inRb = g.eFlags[cur.e] & 2, wasRb = g.eFlags[prev.e] & 2;
    if (inRb && wasRb) continue; // going round the roundabout
    if (inRb && !wasRb) {
      // count exits until we leave the roundabout
      let exits = 0, j = i;
      for (; j < pieces.length && g.eFlags[pieces[j].e] & 2; j++) {
        const pc = pieces[j], endV = pc.rev ? g.eA[pc.e] : g.eB[pc.e];
        for (let a = g.off[endV]; a < g.off[endV + 1]; a++) if (!(g.eFlags[g.adj[a] >> 1] & 2)) { exits++; break; }
      }
      const outName = j < pieces.length ? nameOf(pieces[j].e) : '';
      steps.push({ maneuver: 'ROUNDABOUT_LEFT', instruction: `At the roundabout, take the ${ORD[Math.min(exits, 7)] || `${exits}th`} exit${outName ? ` onto ${outName}` : ''}`, roadName: outName, distanceM: 0, durationS: 0, startAlongM: startAt[i], endAlongM: 0 });
      i = j; // the exit edge itself is covered by this step
      if (i < pieces.length) continue;
      break;
    }
    let delta = headOut(cur) - headIn(prev);
    delta = ((delta + 540) % 360) - 180;
    let m = turnOf(delta);
    // only a real choice point needs a turn instruction
    const v = prev.rev ? g.eA[prev.e] : g.eB[prev.e];
    const choices = g.off[v + 1] - g.off[v];
    if (name === prevName && (m === 'STRAIGHT' || choices <= 2 || Math.abs(delta) < 60)) continue; // staying on the same road
    if (m !== 'STRAIGHT' && choices <= 2 && Math.abs(delta) < 50) m = 'NAME_CHANGE'; // a gentle bend, not a junction: only the name changes
    if (m === 'STRAIGHT') m = 'NAME_CHANGE';
    if (m === 'NAME_CHANGE' && (!name || /^[A-Z]{1,2}\d+[A-Z]?$/.test(name))) continue; // unnamed, or just the route number (A2)
    steps.push({ maneuver: m, instruction: `${WORD[m]}${name ? ` onto ${name}` : ''}`, roadName: name, distanceM: 0, durationS: 0, startAlongM: startAt[i], endAlongM: 0 });
  }
  // main roads: the longest stretches by name, in route order
  const runs: { n: string; m: number }[] = [];
  for (const pc of pieces) { const n = nameOf(pc.e), len = Math.abs(pc.b - pc.a); const last = runs[runs.length - 1]; if (last && last.n === n) last.m += len; else runs.push({ n, m: len }); }
  const big = runs.filter((r) => r.n && r.m > Math.max(800, total * 0.08));
  for (const r of big) if (!roads.includes(r.n)) roads.push(r.n);
  // a name change only a few metres before the next instruction is noise
  for (let k = steps.length - 2; k >= 1; k--) if (steps[k].maneuver === 'NAME_CHANGE' && steps[k + 1].startAlongM - steps[k].startAlongM < 40) steps.splice(k, 1);
  for (let k = steps.length - 1; k >= 1; k--) if (steps[k].maneuver === 'NAME_CHANGE' && steps[k].roadName === steps[k - 1].roadName) steps.splice(k, 1);
  for (let k = 0; k < steps.length; k++) {
    steps[k].endAlongM = k < steps.length - 1 ? steps[k + 1].startAlongM : total;
    steps[k].distanceM = Math.max(0, steps[k].endAlongM - steps[k].startAlongM);
    steps[k].durationS = total ? (steps[k].distanceM / total) * durationS : 0;
  }
  return { path, steps, distanceM: total, durationS, roads };
}
