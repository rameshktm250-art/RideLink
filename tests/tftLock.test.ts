import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { splitAt } from '../src/components/OsmMap';

/** The TFT link works as of ios-build-33 (rider-confirmed). These files must not change for visual work. */
const LOCKED: Record<string, string> = {
  'src/lib/ble/bccu/crypto.ts': '75086376b20fdbb069e9f4b20784cbb2d9f5280f142316f5e855982f533e3bcb',
  'src/lib/ble/bccu/protocol.ts': '6147fa80af56621287969ede269742957281aade68a5b3509b75ac40bedf3aa9',
  'src/lib/ble/bccu/session.ts': '92a55dcb5676668a05d4e9167f253c4b30534f31399420a64292b794a83571fe',
  'src/lib/ble/dashLink.ts': 'b0b96673bd010f51748c88f8ccb0dee9d657b54d690b78d25ca430d8d6028911',
  'src/lib/ble/backendNative.ts': '30c5a72d61b05b142a1fb6ad9ca934246cc76e23ac723fca88dc614dba757b19',
  'src/lib/ble/autoDash.ts': '12718fa4b026baeb0815d65cc33e7da6daa27cf16b57df3e9a4f16d84126c110',
  'src/state/nav.ts': '2e6f4c5fceaed06f60651a78de7b9572be465a1c0c100652752c8bc870641c4f',
};

describe('TFT code is locked', () => {
  for (const [f, sha] of Object.entries(LOCKED)) it(f, () => expect(createHash('sha256').update(readFileSync(f)).digest('hex')).toBe(sha));
});

describe('ridden part of the route', () => {
  const path = [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 0, lng: 2 }];
  const cum = [0, 100, 200];
  it('nothing ridden yet', () => expect(splitAt(path, cum, 0)).toEqual({ done: [], ahead: path }));
  it('cuts mid-segment', () => {
    const r = splitAt(path, cum, 150);
    expect(r.done).toEqual([path[0], path[1], { lat: 0, lng: 1.5 }]);
    expect(r.ahead).toEqual([{ lat: 0, lng: 1.5 }, path[2]]);
  });
  it('finished', () => expect(splitAt(path, cum, 999).done).toEqual(path));
});

import { streetOf } from '../src/components/nav/FloatCards';
describe('turn banner shows just the street', () => {
  it('cuts landmark text', () => expect(streetOf('ROYAL TASTE CAFETERIA onto Wakwella Rd', '')).toBe('Wakwella Rd'));
  it('plain road unchanged', () => expect(streetOf('Pedlar St', 'Turn right onto Pedlar St.')).toBe('Pedlar St'));
  it('from instruction', () => expect(streetOf('', 'Turn left onto Galle Rd.')).toBe('Galle Rd'));
});
