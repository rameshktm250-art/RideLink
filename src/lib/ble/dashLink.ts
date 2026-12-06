import type { DashPayload } from '../nav/types';

export type AdapterStatus = 'simulated' | 'experimental' | 'unavailable';

export interface DashAdapter {
  id: string;
  label: string;
  status: AdapterStatus;
  /** plain-language reason shown in the UI, so we never imply something works when it doesn't */
  note: string;
  available(): boolean;
  send(p: DashPayload): void | Promise<void>;
  close?(): void;
}

/** In-app simulated TFT. Always works; renders via the store below. */
import { create } from 'zustand';
export const useSimTft = create<{ payload: DashPayload | null; set(p: DashPayload | null): void }>((set) => ({
  payload: null,
  set: (payload) => set({ payload }),
}));

export const simulatedTft: DashAdapter = {
  id: 'sim-tft', label: 'Simulated TFT (in this app)', status: 'simulated',
  note: 'Shows exactly what would be sent to a dashboard. Nothing is transmitted over Bluetooth.',
  available: () => true,
  send: (p) => useSimTft.getState().set(p),
};

/**
 * KTM Gen 3 dashboard adapter (EXPERIMENTAL, off until the rider starts it on the Connect page).
 * Uses a port of the community-documented BCCU protocol (docs/BCCU_PORT.md). Not verified on hardware by this project's
 * author: treat every claim that it works as unproven until you have tested it on your own bike (docs/TESTING.md).
 * The dashboard's own "add device" approval on first pairing is never bypassed.
 */
import { BccuSession, type SessionState, type LinkStats, forgetPool } from './bccu/session';
import { bleBackend } from './index';
import { useBle } from './store';

/** Live state of the dashboard handshake, for any screen to show. */
export const useDashLink = create<{ state: SessionState; message: string; stats: LinkStats | null }>(() => ({ state: 'idle', message: '', stats: null }));

export class Gen3Adapter implements DashAdapter {
  id = 'ktm-gen3'; label = 'KTM Gen 3 TFT (Bluetooth LE)'; status: AdapterStatus = 'experimental';
  state: SessionState = 'idle';
  message = '';
  onState?: (s: SessionState, msg?: string) => void;
  private session: BccuSession | null = null;
  private deviceId: string | null = null;
  /** handshakes in a row that stalled for this bike (reset when one succeeds) */
  stalls = 0;
  onLinkLost?: (why: string) => void;

  get note() {
    switch (this.state) {
      case 'handshaking': return 'Handshaking with the dashboard… on first pairing, approve the prompt on the bike.';
      case 'ready': return 'Linked. Directions go to the dashboard while you navigate.';
      case 'failed': return this.message || 'Handshake failed.';
      default: return 'Experimental. Needs the native app or Bluefy, a connected bike, and the community protocol port. Unverified on hardware.';
    }
  }
  available() { return this.state === 'ready'; }

  async start() {
    const ble = useBle.getState();
    if (ble.state !== 'connected' || !ble.deviceId) throw new Error('Connect to the bike first.');
    this.stop();
    this.deviceId = ble.deviceId;
    this.session = new BccuSession({
      backend: bleBackend, deviceId: ble.deviceId, attempt: this.stalls, navStart: navStartMode(), liveEngine: localStorage.getItem('rl.liveEngine') === '1', reuseKeys: localStorage.getItem('rl.reuseKeys') === '1',
      onStats: (st) => useDashLink.setState({ stats: st }), greetName: greetName(),
      onLinkLost: (why) => this.onLinkLost?.(why),
      onState: (s, m) => { if (s === 'ready') this.stalls = 0; if (s === 'failed') this.stalls++; this.state = s; this.message = m ?? ''; useDashLink.setState({ state: s, message: m ?? '' }); this.onState?.(s, m); },
      log: (m) => useBle.setState((st) => ({ log: [`${new Date().toLocaleTimeString()}  ${m}`, ...st.log].slice(0, 80) })),
    });
    await this.session.start();
  }
  stop() { this.session?.stop(); this.session = null; this.state = 'idle'; useDashLink.setState({ state: 'idle', message: '' }); this.onState?.('idle'); }
  /** Forget the stored key pool, e.g. after the dashboard's paired-phone list was cleared. */
  forget() { if (this.deviceId) forgetPool(this.deviceId); }
  send(p: DashPayload) { this.session?.send(p); }
  /** rewrite every slot on the next send */
  refresh() { this.session?.refresh(); }
  /** Parked check: show a sample arrow on the TFT for 10 s. */
  test() {
    if (!this.session || this.state !== 'ready') return false;
    this.session.refresh();
    this.session.banner('RideLink test');
    this.session.send({ kind: 'turn', maneuver: 'TURN_RIGHT', distanceToTurnM: 150, roadName: 'RideLink test', etaMs: Date.now() + 15 * 60000, remainingDistanceM: 5600, remainingDurationS: 900, speedKmh: 0 });
    return true;
  }
  /** after a test: back to a blank guidance area (unless real navigation took over) */
  clear() { this.session?.send({ kind: 'idle', maneuver: 'STRAIGHT', distanceToTurnM: 0, roadName: '', etaMs: 0, remainingDistanceM: 0, remainingDurationS: 0, speedKmh: 0 }); }
  close() { this.stop(); }
}
export const ktmGen3 = new Gen3Adapter();
const greetName = () => { try { const n = localStorage.getItem('rl.greetName'); return n ? n : ''; } catch { return ''; } };
/** TFT start sequence: field-tested standard, or RideConnect's alternative (A/B on your bike). */
export type NavStart = 'original' | 'standard' | 'alt';
export const navStartMode = (): NavStart => { const v = localStorage.getItem('rl.navStart2'); return v === 'standard' || v === 'alt' ? v : 'original'; };
export const setNavStartMode = (m: NavStart) => localStorage.setItem('rl.navStart2', m);

/**
 * Companion bridge: a small native app on the same phone (Android foreground service) owns the Bluetooth link
 * to the dashboard and exposes ws://127.0.0.1:<port>. The PWA pushes JSON snapshots to it.
 * The wire format is ours (docs/COMPANION.md); what the companion does with it toward the bike is up to it.
 */
export class CompanionBridge implements DashAdapter {
  id = 'companion'; label = 'Companion app bridge (localhost)'; status: AdapterStatus = 'experimental';
  note = 'Requires a native companion listening on this phone. Chrome may ask for local-network permission.';
  private ws: WebSocket | null = null;
  state: 'closed' | 'connecting' | 'open' | 'error' = 'closed';
  onState?: (s: CompanionBridge['state']) => void;

  constructor(public url = 'ws://127.0.0.1:8765') {}
  available() { return this.state === 'open'; }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.close();
      this.set('connecting');
      try {
        const ws = new WebSocket(this.url);
        this.ws = ws;
        ws.onopen = () => { this.set('open'); ws.send(JSON.stringify({ v: 1, type: 'hello', app: 'ridelink' })); resolve(); };
        ws.onerror = () => { this.set('error'); reject(new Error('Could not reach the companion app')); };
        ws.onclose = () => this.set('closed');
      } catch (e) { this.set('error'); reject(e); }
    });
  }
  private set(s: CompanionBridge['state']) { this.state = s; this.onState?.(s); }
  send(p: DashPayload) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ v: 1, type: 'nav', payload: p }));
  }
  close() { this.ws?.close(); this.ws = null; }
}

export const companion = new CompanionBridge();
export const ADAPTERS: DashAdapter[] = [simulatedTft, companion, ktmGen3];
