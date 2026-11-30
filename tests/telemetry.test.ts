import { describe, it, expect, beforeEach } from 'vitest';
import * as P from '../src/lib/ble/bccu/protocol';
import * as C from '../src/lib/ble/bccu/crypto';
import { BccuSession } from '../src/lib/ble/bccu/session';
import { useTelemetry, simulatedEngine } from '../src/lib/ble/telemetry';
import type { BleBackend } from '../src/lib/ble/backend';

const mem = new Map<string, string>();
(globalThis as any).localStorage ??= { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };

function notification(vals: [number, 'u8' | 'u16' | 'f32', number][]) {
  const parts: number[] = [7, 0, 0];
  for (const [id, t, v] of vals) {
    const b = new Uint8Array(10 + (t === 'u8' ? 1 : t === 'u16' ? 2 : 4)); const dv = new DataView(b.buffer);
    dv.setBigUint64(0, 123n, true); dv.setUint16(8, id, true);
    if (t === 'u8') dv.setUint8(10, v); else if (t === 'u16') dv.setUint16(10, v, true); else dv.setFloat32(10, v, true);
    parts.push(...b);
  }
  return Uint8Array.from(parts);
}

describe('engine data protocol', () => {
  it('builds configure/control requests byte-exact', () => {
    expect(Array.from(P.telemetryConfigure(5, 303, 300))).toEqual([3, 0, 5, 6, 0x2f, 0x01, 0x2c, 0x01, 0, 0]);
    expect(Array.from(P.telemetryControl(6, 1))).toEqual([4, 0, 6, 2, 1, 0]);
  });
  it('parses RPM, gear and wheel speed', () => {
    const v = P.parseTelemetry(notification([[303, 'u16', 6450], [314, 'u8', 3], [326, 'f32', 47.5]]));
    expect(v).toEqual([{ id: 303, value: 6450 }, { id: 314, value: 3 }, { id: 326, value: 47.5 }]);
  });
  it('ignores other notify codes and stops at unknown datapoints', () => {
    const n = notification([[303, 'u16', 5000]]); n[0] = 8;
    expect(P.parseTelemetry(n)).toEqual([]);
    const u = notification([[303, 'u16', 5000], [999, 'u8', 1], [314, 'u8', 2]]);
    expect(P.parseTelemetry(u)).toEqual([{ id: 303, value: 5000 }]);
  });
});

describe('session engine data', () => {
  beforeEach(() => useTelemetry.getState().reset());
  it('subscribes, requests datapoints without dropping any, and decodes notifications', async () => {
    const writes: { svc: string; ch: string; v: Uint8Array }[] = [];
    const subs: Record<string, (v: Uint8Array) => void> = {};
    const b = { subscribe: async (_d: string, svc: string, ch: string, cb: any) => { subs[ch] = cb; }, write: async (_d: string, svc: string, ch: string, v: Uint8Array) => { writes.push({ svc, ch, v }); } } as unknown as BleBackend;
    const s = new BccuSession({ backend: b, deviceId: 'd' });
    const key = new Uint8Array(16).fill(3), iv = new Uint8Array(16).fill(9);
    (s as any).active = key; (s as any).tempIv = iv;
    await s.startTelemetry();
    await new Promise((r) => setTimeout(r, 5));
    const rpc = writes.filter((w) => w.ch === P.PRPC.REQUEST);
    expect(rpc).toHaveLength(Object.keys(P.DATAPOINTS).length + 1);
    expect(rpc.every((w) => w.svc === P.SVC_PRPC)).toBe(true);
    const last = C.decryptData(rpc[rpc.length - 1].v, key, iv);
    expect(Array.from(last.slice(0, 2))).toEqual([4, 0]);
    subs[P.PRPC.NOTIFICATION](C.encryptData(notification([[303, 'u16', 7200], [314, 'u8', 4]]), key, iv));
    const t = useTelemetry.getState();
    expect(t).toMatchObject({ rpm: 7200, gear: 4, source: 'bike', status: 'live' });
  });
  it('reports unsupported when the bike has no engine-data service', async () => {
    const b = { subscribe: async () => { throw new Error('no service'); }, write: async () => {} } as unknown as BleBackend;
    const s = new BccuSession({ backend: b, deviceId: 'd' });
    (s as any).active = new Uint8Array(16); (s as any).tempIv = new Uint8Array(16);
    await s.startTelemetry();
    expect(useTelemetry.getState().status).toBe('unsupported');
  });
});

describe('test-ride engine simulation', () => {
  it('climbs gears with speed and stays under ~redline', () => {
    const g = [5, 25, 45, 70, 95, 120].map((v) => simulatedEngine(v).gear);
    expect(g).toEqual([...g].sort((a, b) => a - b));
    expect(simulatedEngine(0).gear).toBe(0);
    for (let v = 1; v < 160; v += 7) expect(simulatedEngine(v).rpm).toBeLessThanOrEqual(10500);
  });
});
