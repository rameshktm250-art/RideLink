import { describe, it, expect } from 'vitest';
import { ktmReason, pickKtm } from '../src/lib/ble/ktmFilter';
import { SVC_MAIN } from '../src/lib/ble/bccu/protocol';

describe('KTM-only Bluetooth search', () => {
  const nearby = [
    { id: 'a', name: 'AirPods Pro', rssi: -40 },
    { id: 'b', name: 'Samsung TV', rssi: -50 },
    { id: 'c', name: null, uuids: [SVC_MAIN], rssi: -70 },     // dashboard advertising the KTM service, no name
    { id: 'd', name: 'KTM 390 DUKE', rssi: -60 },
    { id: 'e', name: 'Husqvarna Svartpilen', rssi: -80 },
  ];
  it('keeps only KTM-group dashboards', () => {
    expect(nearby.filter((d) => ktmReason(d)).map((d) => d.id)).toEqual(['c', 'd', 'e']);
  });
  it('your own bike wins even if another KTM is closer', () => {
    expect(pickKtm(nearby, [{ id: 'e', name: 'Husqvarna Svartpilen' }])!.id).toBe('e');
  });
  it('otherwise prefers the advertised dashboard service, then the strongest signal', () => {
    expect(pickKtm(nearby)!.id).toBe('c');
    expect(pickKtm(nearby.filter((d) => d.id !== 'c'))!.id).toBe('d');
  });
  it('a renamed dashboard you connected to before is still found by its id', () => {
    expect(ktmReason({ id: 'x', name: 'Romi bike' }, [{ id: 'x', name: 'old name' }])).toBe('known');
  });
  it('nothing KTM nearby → null', () => { expect(pickKtm(nearby.slice(0, 2))).toBeNull(); });
});
