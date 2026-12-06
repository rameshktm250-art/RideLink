import { BleClient } from '@capacitor-community/bluetooth-le';
import type { BleBackend, BleRef } from './backend';
import { STANDARD_UUIDS, normUuid, viewToBytes } from './backend';
import { SVC_MAIN } from './bccu/protocol';
import { pickKtm, knownBikes, type Seen } from './ktmFilter';

let ready: Promise<void> | null = null;
/** characteristic properties per device (from service discovery) and the write mode that worked */
const charProps = new Map<string, { write?: boolean; writeWithoutResponse?: boolean }>();
export const writeModes = new Map<string, 'response' | 'noResponse'>();
const loaded = new Set<string>();
async function writeMode(id: string, svc: string, ch: string): Promise<'response' | 'noResponse'> {
  const known = writeModes.get(`${id}|${ch}`);
  if (known) return known;
  if (!loaded.has(id)) {
    loaded.add(id);
    try {
      for (const sv of await BleClient.getServices(id))
        for (const c of sv.characteristics) charProps.set(`${id}|${normUuid(c.uuid)}`, { write: !!c.properties.write, writeWithoutResponse: !!c.properties.writeWithoutResponse });
    } catch { loaded.delete(id); }
  }
  const p = charProps.get(`${id}|${ch}`);
  // only offers write-without-response → use it; otherwise acknowledged writes (what Navigator Gen3 does)
  return p && !p.write && p.writeWithoutResponse ? 'noResponse' : 'response';
}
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
    if (!showAll && !prefixes.length) return findKtm();
    const d = await BleClient.requestDevice({
      optionalServices: STANDARD_UUIDS,
      ...(!showAll && prefixes[0] ? { namePrefix: prefixes[0] } : {}),
    });
    return { id: d.deviceId, name: d.name ?? 'Unnamed device' };
  },
  async connect(id, onDrop, timeoutMs = 15000) {
    await init();
    try { await BleClient.getDevices([id]); } catch { /* peripheral already known */ }
    await BleClient.connect(id, () => onDrop(), { timeout: timeoutMs });
  },
  async reconnect(id, onDrop) {
    if (!id) return null;
    await this.connect(id, onDrop);
    return { id, name: 'Saved motorcycle' } satisfies BleRef;
  },
  async disconnect(id) { loaded.delete(id); await BleClient.disconnect(id); },

  async services(id) {
    const list = await BleClient.getServices(id);
    return list.map((s) => ({
      uuid: normUuid(s.uuid),
      chars: s.characteristics.map((c) => ({ uuid: normUuid(c.uuid), props: Object.entries(c.properties).filter(([, v]) => v).map(([k]) => k) })),
    }));
  },
  async read(id, s, c) { return viewToBytes(await BleClient.read(id, normUuid(s), normUuid(c))); },
  /**
   * Write the way the characteristic allows. Navigator Gen3 (Android) uses a plain write request; RideConnect writes the
   * display slots without response. On iPhone a write-with-response to a characteristic that only offers
   * write-without-response is refused, which would leave the TFT blank even though the handshake worked.
   */
  async write(id, s, c, bytes) {
    const svc = normUuid(s), ch = normUuid(c);
    const mode = await writeMode(id, svc, ch);
    if (mode === 'noResponse') { await BleClient.writeWithoutResponse(id, svc, ch, toView(bytes)); writeModes.set(`${id}|${ch}`, mode); return; }
    try { await BleClient.write(id, svc, ch, toView(bytes)); writeModes.set(`${id}|${ch}`, 'response'); }
    catch (e) {
      // refused with response: try without, and remember it for this characteristic
      if (charProps.get(`${id}|${ch}`)?.writeWithoutResponse !== false) {
        await BleClient.writeWithoutResponse(id, svc, ch, toView(bytes));
        writeModes.set(`${id}|${ch}`, 'noResponse');
        return;
      }
      throw e;
    }
  },
  async subscribe(id, s, c, cb) { await BleClient.startNotifications(id, normUuid(s), normUuid(c), (v) => cb(viewToBytes(v))); },
  async watchRssi(id, cb) {
    let stop = false;
    (async () => { while (!stop) { try { cb(await BleClient.readRssi(id)); } catch { /* not connected yet */ } await new Promise((r) => setTimeout(r, 3000)); } })();
    return () => { stop = true; };
  },
};

/**
 * KTM-only search: no list of headphones and TVs. Looks at bikes the phone is already linked to (a linked
 * dashboard stops advertising), then scans for up to 8 s and keeps only KTM-group dashboards: your own bike,
 * anything advertising the KTM dashboard service, or a KTM/Husqvarna/GASGAS name. Picks your bike, else the nearest.
 */
async function findKtm(): Promise<BleRef> {
  const known = knownBikes();
  const seen = new Map<string, Seen>();
  try {
    for (const d of await BleClient.getConnectedDevices([SVC_MAIN])) seen.set(d.deviceId, { id: d.deviceId, name: d.name, uuids: [SVC_MAIN], connected: true });
  } catch { /* not supported */ }
  let found = pickKtm([...seen.values()], known);
  if (!found || !known.length) {
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => { if (done) return; done = true; clearTimeout(t); void BleClient.stopLEScan().catch(() => {}); resolve(); };
      const t = setTimeout(finish, 8000);
      BleClient.requestLEScan({ allowDuplicates: false }, (r) => {
        seen.set(r.device.deviceId, { id: r.device.deviceId, name: r.localName ?? r.device.name, uuids: r.uuids ?? [], rssi: r.rssi });
        const best = pickKtm([...seen.values()], known);
        if (best && known.some((k) => k.id === best.id)) finish(); // your own bike: no need to keep looking
      }).catch(() => finish());
    });
    found = pickKtm([...seen.values()], known);
  }
  if (!found) {
    const err = new Error('No KTM dashboard found nearby. Turn the ignition on, close the official KTM app (it may be holding the bike), or tick "Show all nearby Bluetooth devices".');
    (err as any).name = 'NoKtmFound';
    throw err;
  }
  return { id: found.id, name: found.name || 'KTM dashboard' };
}
