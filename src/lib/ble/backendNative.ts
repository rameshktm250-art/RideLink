import { BleClient } from '@capacitor-community/bluetooth-le';
import type { BleBackend, BleRef } from './backend';
import { STANDARD_UUIDS, normUuid, viewToBytes } from './backend';

let ready: Promise<void> | null = null;
const init = () => (ready ??= BleClient.initialize({ androidNeverForLocation: true }));
const toView = (b: Uint8Array) => new DataView(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

/**
 * Native BLE (CoreBluetooth on iOS). Differences that matter:
 *  - lists EVERY service/characteristic the peripheral exposes (Web Bluetooth cannot),
 *  - iOS handles pairing/bonding itself: the system prompt appears the first time an encrypted characteristic is touched,
 *  - works with the screen locked when UIBackgroundModes contains bluetooth-central (set in Info.plist).
 */
export const nativeBackend: BleBackend = {
  kind: 'native',
  label: 'Native Bluetooth (CoreBluetooth)',
  enumeratesAllServices: true,
  support: () => ({ supported: true }),

  async request({ showAll, prefixes }) {
    await init();
    const d = await BleClient.requestDevice({
      optionalServices: STANDARD_UUIDS,
      ...(!showAll && prefixes[0] ? { namePrefix: prefixes[0] } : {}),
    });
    return { id: d.deviceId, name: d.name ?? 'Unnamed device' };
  },
  async connect(id, onDrop) {
    await init();
    try { await BleClient.getDevices([id]); } catch { /* peripheral already known */ }
    await BleClient.connect(id, () => onDrop(), { timeout: 15000 });
  },
  async reconnect(id, onDrop) {
    if (!id) return null;
    await this.connect(id, onDrop);
    return { id, name: 'Saved motorcycle' } satisfies BleRef;
  },
  async disconnect(id) { await BleClient.disconnect(id); },

  async services(id) {
    const list = await BleClient.getServices(id);
    return list.map((s) => ({
      uuid: normUuid(s.uuid),
      chars: s.characteristics.map((c) => ({ uuid: normUuid(c.uuid), props: Object.entries(c.properties).filter(([, v]) => v).map(([k]) => k) })),
    }));
  },
  async read(id, s, c) { return viewToBytes(await BleClient.read(id, normUuid(s), normUuid(c))); },
  async write(id, s, c, bytes) { await BleClient.write(id, normUuid(s), normUuid(c), toView(bytes)); },
  async subscribe(id, s, c, cb) { await BleClient.startNotifications(id, normUuid(s), normUuid(c), (v) => cb(viewToBytes(v))); },
  async watchRssi(id, cb) {
    let stop = false;
    (async () => { while (!stop) { try { cb(await BleClient.readRssi(id)); } catch { /* not connected yet */ } await new Promise((r) => setTimeout(r, 3000)); } })();
    return () => { stop = true; };
  },
};
