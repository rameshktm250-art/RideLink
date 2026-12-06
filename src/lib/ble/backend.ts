/** One interface over two Bluetooth stacks: Web Bluetooth (browser) and CoreBluetooth/Android BLE (native shell). */

export interface BleRef { id: string; name: string }
export interface GattChar { uuid: string; props: string[] }
export interface GattService { uuid: string; chars: GattChar[]; error?: string }

export interface RequestOpts { showAll: boolean; prefixes: string[]; declared: string[] }

export interface BleBackend {
  kind: 'web' | 'native';
  label: string;
  /** Web Bluetooth only sees services declared up front; native sees everything the device exposes. */
  enumeratesAllServices: boolean;
  support(): { supported: boolean; reason?: string };
  request(o: RequestOpts): Promise<BleRef>;
  connect(id: string, onDrop: () => void, timeoutMs?: number): Promise<void>;
  /** reconnect to a remembered device without the chooser, if the platform can */
  reconnect(id: string | undefined, onDrop: () => void): Promise<BleRef | null>;
  disconnect(id: string): Promise<void>;
  services(id: string, declared: string[]): Promise<GattService[]>;
  read(id: string, service: string, chr: string): Promise<Uint8Array>;
  write(id: string, service: string, chr: string, bytes: Uint8Array): Promise<void>;
  subscribe(id: string, service: string, chr: string, cb: (v: Uint8Array) => void): Promise<void>;
  watchRssi(id: string, cb: (dbm: number) => void): Promise<(() => void) | null>;
}

const BASE = '-0000-1000-8000-00805f9b34fb';
/** 'FFE0' / '180A' / '0000180a' → full lowercase 128-bit form; leaves 128-bit ids alone. */
export function normUuid(u: string): string {
  const s = u.trim().toLowerCase();
  if (/^[0-9a-f]{4}$/.test(s)) return `0000${s}${BASE}`;
  if (/^[0-9a-f]{8}$/.test(s)) return `${s}${BASE}`;
  return s;
}
export const SVC_DEVICE_INFO = normUuid('180a');
export const SVC_BATTERY = normUuid('180f');
export const CHR_BATTERY = normUuid('2a19');
export const INFO_CHARS: Record<string, string> = {
  [normUuid('2a29')]: 'Manufacturer', [normUuid('2a24')]: 'Model', [normUuid('2a26')]: 'Firmware',
  [normUuid('2a27')]: 'Hardware', [normUuid('2a28')]: 'Software',
};
export const STANDARD_UUIDS = ['1800', '1801', '180a', '180f'].map(normUuid);

export const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join(' ');
export const viewToBytes = (dv: DataView) => new Uint8Array(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength));

export interface Diagnostics {
  deviceName: string; deviceId: string; backend: string; allServices: boolean;
  services: GattService[];
  info: Record<string, string>;
  battery?: number;
  notes: string[];
}

export async function buildDiagnostics(b: BleBackend, ref: BleRef, declared: string[]): Promise<Diagnostics> {
  const services = await b.services(ref.id, declared);
  const out: Diagnostics = { deviceName: ref.name, deviceId: ref.id, backend: b.label, allServices: b.enumeratesAllServices, services, info: {}, notes: [] };
  const dec = new TextDecoder();
  for (const s of services) {
    if (s.error) continue;
    for (const c of s.chars) {
      const readable = c.props.includes('read');
      if (readable && normUuid(s.uuid) === SVC_DEVICE_INFO && INFO_CHARS[normUuid(c.uuid)]) {
        try { out.info[INFO_CHARS[normUuid(c.uuid)]] = dec.decode(await b.read(ref.id, s.uuid, c.uuid)); } catch { /* protected */ }
      }
      if (readable && normUuid(s.uuid) === SVC_BATTERY && normUuid(c.uuid) === CHR_BATTERY) {
        try { out.battery = (await b.read(ref.id, s.uuid, c.uuid))[0]; } catch { /* needs encryption */ }
      }
    }
  }
  if (!services.some((s) => !s.error)) out.notes.push('No readable service was found. The dashboard may expose only vendor-specific services; in a browser those must be declared by UUID first (see GATT lab).');
  if (!b.enumeratesAllServices) out.notes.push('Browser mode lists only services declared up front. The native iPhone/Android app lists every service the device exposes.');
  return out;
}
