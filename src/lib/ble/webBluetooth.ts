/**
 * Thin, defensive wrapper around the Web Bluetooth API.
 *
 * What this can do (Chrome/Edge/Samsung Internet on Android, Chrome on desktop):
 *  - show the browser's device chooser and connect to a BLE peripheral,
 *  - read/write/subscribe to GATT characteristics in services that were declared up front,
 *  - watch advertisements (RSSI) where the flag/feature exists.
 * What it cannot do: Bluetooth Classic, bonding control, background operation, iOS Safari.
 */

export const STANDARD_SERVICES: BluetoothServiceUUID[] = [
  'generic_access', 'generic_attribute', 'device_information', 'battery_service',
];

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export function bluetoothSupportReport(): { supported: boolean; reason?: string } {
  if (isWebBluetoothSupported()) return { supported: true };
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua);
  if (isIOS) {
    return {
      supported: false,
      reason: 'Safari and every other iPhone browser use Apple’s engine, which does not implement Web Bluetooth.',
    };
  }
  if (/Firefox/.test(ua)) return { supported: false, reason: 'Firefox does not implement Web Bluetooth. Use Chrome, Edge or Samsung Internet.' };
  return { supported: false, reason: 'This browser does not implement Web Bluetooth. Use Chrome on Android.' };
}

export interface RequestOptions {
  /** Show every nearby BLE device (default) instead of filtering by name prefix. */
  showAll: boolean;
  namePrefixes?: string[];
  extraServices?: BluetoothServiceUUID[];
}

export async function requestMotorcycle(opts: RequestOptions): Promise<BluetoothDevice> {
  const optionalServices = [...STANDARD_SERVICES, ...(opts.extraServices ?? [])];
  if (opts.showAll || !opts.namePrefixes?.length) {
    return navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices });
  }
  return navigator.bluetooth.requestDevice({
    filters: opts.namePrefixes.map((namePrefix) => ({ namePrefix })),
    optionalServices,
  });
}

/** Devices the user already granted to this origin (needs Chrome's persistent-permissions support). */
export async function getRememberedDevices(): Promise<BluetoothDevice[]> {
  try {
    const fn = (navigator.bluetooth as any)?.getDevices;
    return fn ? await fn.call(navigator.bluetooth) : [];
  } catch { return []; }
}

export async function connectGatt(device: BluetoothDevice, timeoutMs = 15000): Promise<BluetoothRemoteGATTServer> {
  if (!device.gatt) throw new Error('Device has no GATT server');
  return await Promise.race([
    device.gatt.connect(),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Connection timed out')), timeoutMs)),
  ]);
}

/** Streams RSSI while the page is open. Returns a stop function, or null if the browser can't. */
export async function watchRssi(device: BluetoothDevice, onRssi: (dbm: number) => void): Promise<(() => void) | null> {
  const d = device as any;
  if (!d.watchAdvertisements) return null;
  const ctl = new AbortController();
  const handler = (e: any) => { if (typeof e.rssi === 'number') onRssi(e.rssi); };
  try {
    d.addEventListener('advertisementreceived', handler);
    await d.watchAdvertisements({ signal: ctl.signal });
    return () => { ctl.abort(); d.removeEventListener('advertisementreceived', handler); };
  } catch {
    d.removeEventListener('advertisementreceived', handler);
    return null;
  }
}


export function parseHex(s: string): Uint8Array {
  const clean = s.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '');
  if (clean.length === 0 || clean.length % 2) throw new Error('Hex must have an even number of digits');
  return Uint8Array.from(clean.match(/../g)!.map((h) => parseInt(h, 16)));
}
