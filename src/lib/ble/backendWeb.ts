import type { BleBackend, BleRef, GattService } from './backend';
import { STANDARD_UUIDS, normUuid } from './backend';
import { SVC_MAIN, SVC_PRPC } from './bccu/protocol';
import { bluetoothSupportReport, connectGatt, getRememberedDevices, requestMotorcycle, watchRssi } from './webBluetooth';

const devices = new Map<string, BluetoothDevice>();
const remember = (d: BluetoothDevice): BleRef => { devices.set(d.id, d); return { id: d.id, name: d.name ?? 'Unnamed device' }; };

const propsOf = (p: BluetoothCharacteristicProperties) =>
  (['broadcast', 'read', 'writeWithoutResponse', 'write', 'notify', 'indicate', 'authenticatedSignedWrites'] as const).filter((k) => (p as any)[k]);

async function char(id: string, service: string, chr: string) {
  const d = devices.get(id);
  if (!d?.gatt?.connected) throw new Error('Not connected');
  return (await d.gatt.getPrimaryService(normUuid(service))).getCharacteristic(normUuid(chr));
}

export const webBackend: BleBackend = {
  kind: 'web',
  label: 'Web Bluetooth',
  enumeratesAllServices: false,
  support: bluetoothSupportReport,

  async request({ showAll, prefixes, declared }) {
    return remember(await requestMotorcycle({ showAll, namePrefixes: prefixes, extraServices: [...new Set([...declared, SVC_MAIN, SVC_PRPC])] }));
  },
  async connect(id, onDrop) {
    const d = devices.get(id);
    if (!d) throw new Error('Device not known to this page — scan again.');
    d.removeEventListener('gattserverdisconnected', onDrop);
    d.addEventListener('gattserverdisconnected', onDrop);
    await connectGatt(d);
  },
  async reconnect(id, onDrop) {
    const known = await getRememberedDevices();
    const d = known.find((x) => !id || x.id === id) ?? (id ? devices.get(id) : undefined);
    if (!d) return null;
    const ref = remember(d);
    await this.connect(ref.id, onDrop);
    return ref;
  },
  async disconnect(id) { devices.get(id)?.gatt?.disconnect(); },

  async services(id, declared) {
    const srv = devices.get(id)?.gatt;
    if (!srv?.connected) return [];
    const out: GattService[] = [];
    for (const uuid of [...STANDARD_UUIDS, ...declared.map(normUuid)]) {
      try {
        const svc = await srv.getPrimaryService(uuid);
        out.push({ uuid, chars: (await svc.getCharacteristics()).map((c) => ({ uuid: c.uuid, props: propsOf(c.properties) })) });
      } catch (e: any) {
        out.push({ uuid, chars: [], error: e?.name === 'NotFoundError' ? 'not present (or not declared)' : String(e?.message ?? e) });
      }
    }
    return out;
  },
  async read(id, s, c) { const v = await (await char(id, s, c)).readValue(); return new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)); },
  async write(id, s, c, bytes) { await (await char(id, s, c)).writeValueWithResponse(bytes as BufferSource); },
  async subscribe(id, s, c, cb) {
    const ch = await char(id, s, c);
    ch.addEventListener('characteristicvaluechanged', (e: any) => { const v: DataView = e.target.value; cb(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))); });
    await ch.startNotifications();
  },
  async watchRssi(id, cb) { const d = devices.get(id); return d ? watchRssi(d, cb) : null; },
};
