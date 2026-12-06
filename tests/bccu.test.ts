import { describe, it, expect, beforeEach } from 'vitest';
import * as C from '../src/lib/ble/bccu/crypto';
import * as P from '../src/lib/ble/bccu/protocol';
import { BccuSession } from '../src/lib/ble/bccu/session';
import type { BleBackend } from '../src/lib/ble/backend';
import type { DashPayload } from '../src/lib/nav/types';

// minimal localStorage for node
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
beforeEach(() => mem.clear());

const seq = (start = 1) => { let n = start; return (len: number) => Uint8Array.from({ length: len }, () => (n++ * 37) & 0xff); };

describe('bccu crypto (self-consistency only; not hardware-verified)', () => {
  it('frame/unframe round-trips for every length 0..40', () => {
    for (let n = 0; n <= 40; n++) {
      const d = Uint8Array.from({ length: n }, (_, i) => i + 1);
      const f = C.frame(d, seq());
      expect(f.length % 16).toBe(0);
      expect(Array.from(C.unframe(f))).toEqual(Array.from(d));
    }
  });
  it('data encrypt/decrypt round-trips', () => {
    const key = seq(3)(16), iv = seq(9)(16), d = new TextEncoder().encode('hello dash');
    expect(Array.from(C.decryptData(C.encryptData(d, key, iv), key, iv))).toEqual(Array.from(d));
  });
  it('control block is exactly 16 bytes and round-trips', () => {
    const key = seq(5)(16), iv = seq(7)(16), m = C.buildControlMessage(16 | 3, seq());
    expect([m[2], m[4], m[6]]).toEqual([0xff, 19, 1]);
    const e = C.encryptControl(m, key, iv);
    expect(e.length).toBe(16);
    expect(Array.from(C.decryptControl(e, key, iv))).toEqual(Array.from(m));
  });
  it('temp iv/secret interleave nonces as specified', () => {
    const m1 = Uint8Array.from({ length: 16 }, (_, i) => i), m2 = Uint8Array.from({ length: 16 }, (_, i) => 100 + i);
    const { iv, secret } = C.computeTempIvAndSecret(m1, m2);
    expect(Array.from(iv)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 100, 101, 102, 103, 104, 105, 106, 107]);
    expect(Array.from(secret)).toEqual([108, 109, 110, 111, 112, 113, 114, 115, 0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it('mirrored is a palindrome of bytes 8..16', () => {
    const c = Uint8Array.from({ length: 16 }, (_, i) => i);
    expect(Array.from(C.buildMirrored(c))).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 15, 14, 13, 12, 11, 10, 9, 8]);
  });
  it('derives 16 distinct 16-byte keys deterministically', () => {
    const a = seq(1)(16), b = C.buildMirrored(a), iv = seq(2)(16), sec = seq(3)(16);
    const k1 = C.deriveSessionKeys(a, b, iv, sec), k2 = C.deriveSessionKeys(a, b, iv, sec);
    expect(k1.length).toBe(16);
    expect(k1.every((k) => k.length === 16)).toBe(true);
    expect(new Set(k1.map(C.toHex)).size).toBe(16);
    expect(k1.map(C.toHex)).toEqual(k2.map(C.toHex));
  });
});

describe('bccu protocol payloads', () => {
  it('builds labels with visibility byte and 3-dot truncation', () => {
    expect(Array.from(P.labelPayload('110 m', 8))).toEqual([3, ...new TextEncoder().encode('110 m')]);
    expect(new TextDecoder().decode(P.labelPayload('Galle Road Colombo', 8).slice(1))).toBe('Galle...');
  });
  it('nav state flags and icon payload', () => {
    expect(Array.from(P.navigationStatePayload(true, true))).toEqual([3, 255]);
    expect(Array.from(P.turnIconPayload(P.Icon.QUITE_LEFT))).toEqual([3, 12]);
  });
  it('maps every maneuver to a defined icon; roundabout follows traffic side', () => {
    const all = ['DEPART','STRAIGHT','NAME_CHANGE','TURN_LEFT','TURN_RIGHT','TURN_SLIGHT_LEFT','TURN_SLIGHT_RIGHT','TURN_SHARP_LEFT','TURN_SHARP_RIGHT','UTURN_LEFT','UTURN_RIGHT','RAMP_LEFT','RAMP_RIGHT','MERGE','FORK_LEFT','FORK_RIGHT','ROUNDABOUT_LEFT','ROUNDABOUT_RIGHT','FERRY','FERRY_TRAIN','ARRIVE'] as const;
    for (const m of all) expect(P.iconFor(m)).toBeGreaterThan(0);
    expect(P.iconFor('ROUNDABOUT_LEFT', true)).toBe(P.Icon.RAB_SECT_8_LH);
    expect(P.iconFor('ROUNDABOUT_LEFT', false)).toBe(P.Icon.RAB_SECT_8_RH);
  });
});

/** A fake "bike" built from the same primitives: proves our state machine is internally consistent, NOT that a real dash agrees. */
function fakeBike() {
  const writes: { ch: string; v: Uint8Array }[] = [];
  let authCb: ((v: Uint8Array) => void) | null = null;
  const b: BleBackend = {
    kind: 'native', label: 'fake', enumeratesAllServices: true, support: () => ({ supported: true }),
    request: async () => ({ id: 'x', name: 'x' }), connect: async () => {}, reconnect: async () => null, disconnect: async () => {},
    services: async () => [], read: async () => new Uint8Array(), watchRssi: async () => null,
    write: async (_id, _s, ch, v) => { writes.push({ ch, v }); },
    subscribe: async (_id, _s, ch, cb) => { if (ch === P.CH.AUTH_REQUEST) authCb = cb; },
  };
  return { b, writes, push: (v: Uint8Array) => authCb!(v), last: (ch: string) => [...writes].reverse().find((w) => w.ch === ch) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('bccu session handshake against a self-made fake bike', () => {
  it('first pairing → ready → writes decryptable nav data, only changed slots', async () => {
    const bike = fakeBike();
    const states: string[] = [];
    const s = new BccuSession({ backend: bike.b, deviceId: 'dev1', rnd: seq(11), onState: (st) => states.push(st) });
    await s.start();
    const m1 = seq(200)(16);
    bike.push(m1);
    await tick();
    const m2 = bike.last(P.CH.AUTH_REPLY)!.v;
    expect(m2.length).toBe(16);
    const { iv, secret } = C.computeTempIvAndSecret(m1, m2);

    const ctl = (cmd: number) => { const m = new Uint8Array(16).fill(7); m[2] = cmd; return C.encryptControl(m, secret, iv); };
    bike.push(ctl(P.CMD_HELLO)); await tick();
    expect(C.decryptControl(bike.last(P.CH.AUTH_REPLY)!.v, secret, iv)[4]).toBe(P.CMD_HELLO);

    const challenge = Uint8Array.from({ length: 16 }, (_, i) => (i * 13 + 5) & 0xff);
    const gk = challenge.slice(); gk[2] = P.CMD_GENERATE_KEYS;
    bike.push(C.encryptControl(gk, secret, iv)); await tick();
    expect(C.decryptControl(bike.last(P.CH.AUTH_REPLY)!.v, secret, iv)[4]).toBe(2);
    const keys = C.deriveSessionKeys(gk, C.buildMirrored(gk), iv, secret);

    bike.push(ctl(16 | 5)); await tick();
    expect(C.decryptControl(bike.last(P.CH.AUTH_REPLY)!.v, secret, iv)[4]).toBe(16 | 5);
    expect(s.state).toBe('ready');
    expect(states).toContain('ready');
    await tick();
    expect(Array.from(C.decryptData(bike.last(P.CH.NAVIGATION_STATE)!.v, keys[5], iv))).toEqual([3, 255]);

    const p: DashPayload = { kind: 'turn', maneuver: 'TURN_LEFT', distanceToTurnM: 240, roadName: 'Galle Road', etaMs: Date.now() + 600000, remainingDistanceM: 5200, remainingDurationS: 600, speedKmh: 30 };
    s.send(p); await tick(); await tick();
    expect(Array.from(C.decryptData(bike.last(P.CH.TURN_ICON)!.v, keys[5], iv))).toEqual([3, P.Icon.QUITE_LEFT]);
    expect(new TextDecoder().decode(C.decryptData(bike.last(P.CH.TURN_ROAD)!.v, keys[5], iv).slice(1))).toBe('Galle Road');
    const n = bike.writes.length;
    s.send(p); await tick();
    expect(bike.writes.length).toBe(n); // unchanged payload → no writes
    s.send({ ...p, distanceToTurnM: 120 }); await tick(); await tick();
    expect(bike.writes.length).toBe(n + 1); // only the distance slot
    // the key pool was stored for silent reconnects
    expect(localStorage.getItem('rl.bccu.pool.dev1')?.split(',').length).toBe(16);
  });

  it('times out with an honest message when the bike never answers', async () => {
    const bike = fakeBike();
    let msg = '';
    const s = new BccuSession({ backend: bike.b, deviceId: 'dev2', timeoutMs: 20, onState: (st, m) => { if (st === 'failed') msg = m ?? ''; } });
    await s.start();
    await new Promise((r) => setTimeout(r, 60));
    expect(s.state).toBe('failed');
    expect(msg).toMatch(/approve/i);
  });

  it('does not write before authentication', async () => {
    const bike = fakeBike();
    const s = new BccuSession({ backend: bike.b, deviceId: 'dev3' });
    await s.start();
    s.send({ kind: 'turn', maneuver: 'STRAIGHT', distanceToTurnM: 10, roadName: 'x', etaMs: 0, remainingDistanceM: 10, remainingDurationS: 1, speedKmh: 0 });
    await tick();
    expect(bike.writes.length).toBe(0);
  });
});

/** run a fake bike to "ready" and return helpers */
async function readySession(opts: { failWrites?: () => boolean; onLinkLost?: (w: string) => void } = {}) {
  const bike = fakeBike();
  if (opts.failWrites) { const w = bike.b.write; bike.b.write = async (...a) => { if (opts.failWrites!() && a[2] !== P.CH.AUTH_REPLY) throw new Error('GATT write failed'); return w(...a); }; }
  const s = new BccuSession({ backend: bike.b, deviceId: 'devR', rnd: seq(11), onLinkLost: opts.onLinkLost });
  await s.start();
  const m1 = seq(200)(16); bike.push(m1); await tick();
  const { iv, secret } = C.computeTempIvAndSecret(m1, bike.last(P.CH.AUTH_REPLY)!.v);
  const gk = Uint8Array.from({ length: 16 }, (_, i) => (i * 13 + 5) & 0xff); gk[2] = P.CMD_GENERATE_KEYS;
  bike.push(C.encryptControl(gk, secret, iv)); await tick();
  const keys = C.deriveSessionKeys(gk, C.buildMirrored(gk), iv, secret);
  const sel = new Uint8Array(16).fill(7); sel[2] = 16 | 3; bike.push(C.encryptControl(sel, secret, iv)); await tick(); await tick();
  return { s, bike, m1, iv, key: keys[3] };
}
const turn: DashPayload = { kind: 'turn', maneuver: 'TURN_RIGHT', distanceToTurnM: 300, roadName: 'Main St', etaMs: Date.now() + 60000, remainingDistanceM: 900, remainingDurationS: 120, speedKmh: 20 };

describe('dashboard link stability (techniques from field-tested Gen-3 apps)', () => {
  it('the dash repeating its opening nonce restarts the key exchange instead of stalling', async () => {
    const bike = fakeBike();
    const s = new BccuSession({ backend: bike.b, deviceId: 'devM', rnd: seq(11) });
    await s.start();
    const m1 = seq(200)(16);
    bike.push(m1); await tick();
    const first = bike.last(P.CH.AUTH_REPLY)!.v;
    bike.push(m1); await tick();                      // "round 1 repeat"
    const second = bike.last(P.CH.AUTH_REPLY)!.v;
    expect(Array.from(second)).not.toEqual(Array.from(first)); // a fresh m2 was sent
    // and the handshake completes with the NEW nonce pair
    const { iv, secret } = C.computeTempIvAndSecret(m1, second);
    const gk = Uint8Array.from({ length: 16 }, (_, i) => (i * 11 + 3) & 0xff); gk[2] = P.CMD_GENERATE_KEYS;
    bike.push(C.encryptControl(gk, secret, iv)); await tick();
    const sel = new Uint8Array(16).fill(1); sel[2] = 16 | 2; bike.push(C.encryptControl(sel, secret, iv)); await tick();
    expect(s.state).toBe('ready');
  });

  it('a failed write is retried on the next update instead of leaving a stale arrow', async () => {
    let fail = false;
    const { s, bike, iv, key } = await readySession({ failWrites: () => fail });
    fail = true; s.send(turn); await tick(); await tick(); await tick();
    fail = false; const before = bike.writes.length;
    s.send(turn); await tick(); await tick(); await tick(); // same payload: before the fix this sent nothing
    expect(bike.writes.length).toBeGreaterThan(before);
    expect(Array.from(C.decryptData(bike.last(P.CH.TURN_ICON)!.v, key, iv))[0]).toBe(3);
  });

  it('refresh() rewrites every slot (heals a blanked dash screen)', async () => {
    const { s, bike } = await readySession();
    s.send(turn); await tick(); await tick(); await tick();
    const n = bike.writes.length;
    s.refresh(); s.send(turn); await tick(); await tick(); await tick(); await tick();
    expect(bike.writes.length - n).toBeGreaterThanOrEqual(5); // all 5 display slots rewritten (mode A: no extra nav-state write)
  });

  it('three failed writes in a row report the link as lost (app then drops and relinks)', async () => {
    let lost = '';
    let fail = false;
    const { s } = await readySession({ failWrites: () => fail, onLinkLost: (w) => (lost = w) });
    fail = true; s.send(turn); for (let i = 0; i < 8; i++) await tick();
    expect(lost).toMatch(/writes failed/);
  });

  it('after a stalled handshake, the next attempt does not trust the stored keys (lets the dash re-pair)', async () => {
    mem.set('rl.bccu.pool.devS', Array.from({ length: 16 }, () => '00'.repeat(16)).join(','));
    const bike = fakeBike();
    const s = new BccuSession({ backend: bike.b, deviceId: 'devS', rnd: seq(11), attempt: 1 });
    await s.start();
    const m1 = seq(200)(16); bike.push(m1); await tick();
    const { iv, secret } = C.computeTempIvAndSecret(m1, bike.last(P.CH.AUTH_REPLY)!.v);
    const hello = new Uint8Array(16).fill(9); hello[2] = P.CMD_HELLO;
    bike.push(C.encryptControl(hello, secret, iv)); await tick();
    expect(C.decryptControl(bike.last(P.CH.AUTH_REPLY)!.v, secret, iv)[4]).toBe(P.CMD_HELLO); // echo, not GENERATE_KEYS
  });
});

describe('switching the TFT into guidance (order used by the Gen-3 apps that work on real bikes)', () => {
  async function run(navStart?: 'original' | 'standard' | 'alt') {
    const events: string[] = [];
    const bike = fakeBike();
    const sub = bike.b.subscribe; bike.b.subscribe = async (id, s, ch, cb) => { events.push(`sub ${ch.slice(9, 13)}`); return sub(id, s, ch, cb); };
    const w = bike.b.write; bike.b.write = async (id, s, ch, v) => { if (ch !== P.CH.AUTH_REPLY) events.push(`write ${ch.slice(9, 13)}`); return w(id, s, ch, v); };
    const s = new BccuSession({ backend: bike.b, deviceId: 'devG' + (navStart ?? ''), rnd: seq(11), navStart });
    await s.start();
    const m1 = seq(200)(16); bike.push(m1); await tick();
    const { iv, secret } = C.computeTempIvAndSecret(m1, bike.last(P.CH.AUTH_REPLY)!.v);
    const gk = Uint8Array.from({ length: 16 }, (_, i) => (i * 13 + 5) & 0xff); gk[2] = P.CMD_GENERATE_KEYS;
    bike.push(C.encryptControl(gk, secret, iv)); await tick();
    const key = C.deriveSessionKeys(gk, C.buildMirrored(gk), iv, secret)[4];
    const sel = new Uint8Array(16).fill(7); sel[2] = 16 | 4; bike.push(C.encryptControl(sel, secret, iv));
    for (let i = 0; i < 8; i++) await tick();
    return { events, bike, iv, key };
  }
  it('mode A (default) = exactly the first working build: NAVIGATION_STATE [03 FF] only, no extra requests', async () => {
    const { events, bike, iv, key } = await run();
    expect(events.filter((e) => e.startsWith('sub ')).map((e) => e.slice(4))).toEqual(['0701']); // only the auth channel
    const writes = events.filter((e) => e.startsWith('write '));
    expect(writes[0]).toBe('write 0703');                                   // navigation on, first
    expect(writes.slice(1).sort()).toEqual(['write 0704', 'write 0705', 'write 070a', 'write 0707'].sort()); // greeting + banner
    expect(Array.from(C.decryptData(bike.last(P.CH.NAVIGATION_STATE)!.v, key, iv))).toEqual([3, 255]);
    await new Promise((r) => setTimeout(r, 3200));
    expect(bike.writes.some((w) => w.ch === P.PRPC.REQUEST)).toBe(false); // no engine-data burst
  }, 6000);
  it('mode B: listen on 0103 and 070b first, then NAVIGATION_STATE [03 FF]', async () => {
    const { events, bike, iv, key } = await run('standard');
    const i0103 = events.indexOf('sub 0103'), i070b = events.indexOf('sub 070b'), iState = events.indexOf('write 0703');
    expect(i0103).toBeGreaterThan(-1); expect(i070b).toBeGreaterThan(i0103); expect(iState).toBeGreaterThan(i070b);
    expect(Array.from(C.decryptData(bike.last(P.CH.NAVIGATION_STATE)!.v, key, iv))).toEqual([3, 255]);
  });
  it('mode C (RideConnect): 070C ← 0x64, then NAVIGATION_STATE [03 31], [03 32]', async () => {
    const { bike, iv, key } = await run('alt');
    expect(Array.from(C.decryptData(bike.last(P.CH.TBT_NAV_RESPONSE)!.v, key, iv))).toEqual([0x64]);
    const states = bike.writes.filter((w) => w.ch === P.CH.NAVIGATION_STATE).map((w) => Array.from(C.decryptData(w.v, key, iv)));
    expect(states).toEqual([[3, 0x31], [3, 0x32]]);
  });
});

describe('keys (why "Linked" can still show nothing)', () => {
  it('by default a saved key pool is NOT reused: fresh keys from the TFT every connection', async () => {
    mem.set('rl.bccu.pool.devK', Array.from({ length: 16 }, () => '11'.repeat(16)).join(','));
    const bike = fakeBike();
    let keys = '';
    const s = new BccuSession({ backend: bike.b, deviceId: 'devK', rnd: seq(11), onStats: (st) => (keys = st.keys) });
    await s.start();
    const m1 = seq(200)(16); bike.push(m1); await tick();
    const { iv, secret } = C.computeTempIvAndSecret(m1, bike.last(P.CH.AUTH_REPLY)!.v);
    const hello = new Uint8Array(16).fill(9); hello[2] = P.CMD_HELLO;
    bike.push(C.encryptControl(hello, secret, iv)); await tick();
    expect(C.decryptControl(bike.last(P.CH.AUTH_REPLY)!.v, secret, iv)[4]).toBe(P.CMD_HELLO); // asks the TFT for new keys
    const gk = Uint8Array.from({ length: 16 }, (_, i) => (i * 7 + 1) & 0xff); gk[2] = P.CMD_GENERATE_KEYS;
    bike.push(C.encryptControl(gk, secret, iv)); await tick();
    expect(keys).toBe('fresh');
  });
  it('reusing saved keys is opt-in', async () => {
    mem.set('rl.bccu.pool.devK2', Array.from({ length: 16 }, () => '11'.repeat(16)).join(','));
    const bike = fakeBike();
    let keys = '';
    const s = new BccuSession({ backend: bike.b, deviceId: 'devK2', rnd: seq(11), reuseKeys: true, onStats: (st) => (keys = st.keys) });
    await s.start();
    const m1 = seq(200)(16); bike.push(m1); await tick();
    const { iv, secret } = C.computeTempIvAndSecret(m1, bike.last(P.CH.AUTH_REPLY)!.v);
    const hello = new Uint8Array(16).fill(9); hello[2] = P.CMD_HELLO;
    bike.push(C.encryptControl(hello, secret, iv)); await tick();
    expect(C.decryptControl(bike.last(P.CH.AUTH_REPLY)!.v, secret, iv)[4]).toBe(P.CMD_GENERATE_KEYS);
    expect(keys).toBe('saved');
  });
});

describe('connect greeting (as Navigator Gen3 does)', () => {
  it('START icon + "Hi <name>!" in the guidance area and a bottom banner, right after linking', async () => {
    const bike = fakeBike();
    const s = new BccuSession({ backend: bike.b, deviceId: 'devH', rnd: seq(11), greetName: 'Romi' });
    await s.start();
    const m1 = seq(200)(16); bike.push(m1); await tick();
    const { iv, secret } = C.computeTempIvAndSecret(m1, bike.last(P.CH.AUTH_REPLY)!.v);
    const gk = Uint8Array.from({ length: 16 }, (_, i) => (i * 13 + 5) & 0xff); gk[2] = P.CMD_GENERATE_KEYS;
    bike.push(C.encryptControl(gk, secret, iv)); await tick();
    const key = C.deriveSessionKeys(gk, C.buildMirrored(gk), iv, secret)[2];
    const sel = new Uint8Array(16).fill(7); sel[2] = 16 | 2; bike.push(C.encryptControl(sel, secret, iv));
    for (let i = 0; i < 10; i++) await tick();
    expect(Array.from(C.decryptData(bike.last(P.CH.TURN_ICON)!.v, key, iv))).toEqual([3, P.Icon.START]);
    expect(new TextDecoder().decode(C.decryptData(bike.last(P.CH.TURN_ROAD)!.v, key, iv).slice(1))).toBe('Hi Romi!');
    const banner = C.decryptData(bike.last(P.CH.NOTIFICATION)!.v, key, iv);
    expect(banner[0]).toBe(3); expect(new TextDecoder().decode(banner.slice(2))).toBe('RideLink linked');
  });
});
