import { rememberBike, knownBikes } from './ktmFilter';
import { create } from 'zustand';
import { bleBackend as backend } from './index';
import { buildDiagnostics, type BleRef, type Diagnostics } from './backend';

export type LinkState = 'idle' | 'choosing' | 'connecting' | 'connected' | 'reconnecting' | 'error';

interface BleState {
  state: LinkState;
  deviceName: string | null;
  deviceId: string | null;
  rssi: number | null;
  error: string | null;
  diagnostics: Diagnostics | null;
  log: string[];
  extraServices: string[];
  showAll: boolean;
  namePrefixes: string;
  setShowAll(v: boolean): void;
  setNamePrefixes(v: string): void;
  addService(uuid: string): void;
  scanAndConnect(): Promise<BleRef | null>;
  reconnect(deviceId?: string): Promise<boolean>;
  /** quiet connect on app open: your last bike, else a KTM-only search. Never shows an error. */
  autoConnect(byUser?: boolean): Promise<boolean>;
  disconnect(): void;
  refreshDiagnostics(): Promise<void>;
}

let current: BleRef | null = null;
let stopRssi: (() => void) | null = null;
let manualDisconnect = false;
let retries = 0;
const stamp = () => new Date().toLocaleTimeString();

export const useBle = create<BleState>((set, get) => {
  const log = (m: string) => set((s) => ({ log: [`${stamp()}  ${m}`, ...s.log].slice(0, 80) }));

  async function afterConnect(ref: BleRef) {
    current = ref;
    retries = 0;
    set({ state: 'connected', deviceName: ref.name, deviceId: ref.id, error: null });
    rememberBike({ id: ref.id, name: ref.name });
    log(`Connected to ${ref.name} via ${backend.label}`);
    stopRssi?.();
    stopRssi = await backend.watchRssi(ref.id, (r) => set({ rssi: r }));
    if (!stopRssi) log('Signal strength (RSSI) is not available here.');
    await get().refreshDiagnostics();
  }

  async function onDrop() {
    log('Link dropped');
    set({ state: manualDisconnect ? 'idle' : 'reconnecting', rssi: null });
    if (manualDisconnect || !current) return;
    // Like other Gen-3 apps on real bikes: after a drop retry fast (0.5 / 1.5 / 3 s, 8 s each), then keep trying
    // every 10 s with no limit (a pending connect on iPhone completes the moment the dash is back in range / switched on).
    const ladder = [500, 1500, 3000];
    let attempt = 0;
    while (!manualDisconnect && current) {
      const wait = ladder[attempt] ?? 10_000;
      attempt++;
      log(`Reconnecting in ${(wait / 1000).toFixed(1)} s (try ${attempt})`);
      await new Promise((r) => setTimeout(r, wait));
      if (manualDisconnect || get().state === 'connected') return;
      try { await backend.connect(current.id, onDrop, attempt <= ladder.length ? 8000 : 15000); await afterConnect(current); return; }
      catch (e: any) { log(`Retry failed: ${e?.message ?? e}`); }
    }
    if (!manualDisconnect) set({ state: 'error', error: 'Lost connection. Make sure the bike is on and in range, then tap Reconnect.' });
  }

  return {
    state: 'idle', deviceName: null, deviceId: null, rssi: null, error: null, diagnostics: null, log: [],
    extraServices: JSON.parse(localStorage.getItem('rl.extraServices') ?? '[]'),
    showAll: localStorage.getItem('rl.showAll') === '1', // KTM-only search unless the rider ticks "show all"
    namePrefixes: localStorage.getItem('rl.namePrefixes') ?? '',
    setShowAll: (v) => { localStorage.setItem('rl.showAll', v ? '1' : '0'); set({ showAll: v }); },
    setNamePrefixes: (v) => { localStorage.setItem('rl.namePrefixes', v); set({ namePrefixes: v }); },
    addService: (uuid) => {
      const u = uuid.trim().toLowerCase();
      if (!u || get().extraServices.includes(u)) return;
      const next = [...get().extraServices, u];
      localStorage.setItem('rl.extraServices', JSON.stringify(next));
      set({ extraServices: next });
      log(backend.enumeratesAllServices ? `Noted service ${u}.` : `Declared service ${u}. Re-scan/connect to make the browser grant access to it.`);
    },

    async scanAndConnect() {
      manualDisconnect = false;
      set({ state: 'choosing', error: null });
      try {
        const ref = await backend.request({
          showAll: get().showAll,
          prefixes: get().namePrefixes.split(',').map((s) => s.trim()).filter(Boolean),
          declared: get().extraServices,
        });
        set({ state: 'connecting' });
        log(`Selected ${ref.name}; opening GATT connection…`);
        await backend.connect(ref.id, onDrop);
        await afterConnect(ref);
        return ref;
      } catch (e: any) {
        if (e?.name === 'NotFoundError' || /cancel/i.test(String(e?.message))) { set({ state: 'idle' }); log('Chooser closed without a selection'); return null; }
        const msg = friendly(e);
        set({ state: 'error', error: msg });
        log(`Error: ${msg}`);
        return null;
      }
    },

    async reconnect(deviceId) {
      manualDisconnect = false;
      set({ state: 'connecting', error: null });
      try {
        const ref = await backend.reconnect(deviceId ?? current?.id, onDrop);
        if (!ref) { set({ state: 'idle' }); log('No remembered device available here — use Scan.'); return false; }
        await afterConnect({ ...ref, name: get().diagnostics?.deviceName ?? ref.name });
        return true;
      } catch (e: any) {
        set({ state: 'error', error: friendly(e) });
        log(`Reconnect failed: ${friendly(e)}`);
        return false;
      }
    },

    async autoConnect(byUser = false) {
      if (byUser) manualDisconnect = false; // the rider tapped Connect: that overrides an earlier Disconnect
      if (['connected', 'connecting', 'choosing', 'reconnecting'].includes(get().state) || manualDisconnect) return get().state === 'connected';
      const quiet = (m: string) => { set({ state: 'idle', error: null }); log(`Auto-connect: ${m}`); return false; };
      const known = knownBikes()[0];
      set({ state: 'connecting', error: null });
      if (known) {
        try { await backend.connect(known.id, onDrop); await afterConnect({ id: known.id, name: known.name }); return true; }
        catch (e: any) { log(`Auto-connect to ${known.name}: ${e?.message ?? e}`); }
      }
      try {
        const ref = await backend.request({ showAll: false, prefixes: [], declared: get().extraServices });
        await backend.connect(ref.id, onDrop);
        await afterConnect(ref);
        return true;
      } catch (e: any) { return quiet(e?.message ?? String(e)); }
    },

    disconnect() {
      manualDisconnect = true;
      stopRssi?.(); stopRssi = null;
      if (current) backend.disconnect(current.id).catch(() => {});
      set({ state: 'idle', rssi: null });
      log('Disconnected by user');
    },

    async refreshDiagnostics() {
      if (!current || get().state !== 'connected') return;
      try { set({ diagnostics: await buildDiagnostics(backend, current, get().extraServices) }); }
      catch (e: any) { log(`Diagnostics failed: ${e?.message ?? e}`); }
    },
  };
});

function friendly(e: any): string {
  const n = e?.name, m = String(e?.message ?? e);
  if (n === 'NoKtmFound') return m;
  if (n === 'SecurityError') return 'Bluetooth permission was blocked. Allow Bluetooth/Nearby devices and serve the app over HTTPS.';
  if (n === 'NetworkError' || /GATT|timed out|timeout|connection/i.test(m)) return 'Could not open a connection. The dashboard talks to one app at a time: close the official KTM app (or turn its Bluetooth off in iPhone Settings), switch the ignition off and on, then try again.';
  if (n === 'NotSupportedError') return 'This device cannot be used with this Bluetooth stack.';
  return m;
}
