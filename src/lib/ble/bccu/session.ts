/**
 * Experimental BCCU session: handshake + encrypted navigation writes over a BleBackend.
 * Port of the navigation path of NavGen3's BccuConnectionService.kt (MIT). Unverified on hardware by RideLink.
 *
 * First pairing: the dashboard shows its own "add device" prompt and the rider must approve it there.
 * RideLink never skips or fakes that step. If the bike refuses, this session simply times out.
 */
import type { BleBackend } from '../backend';
import type { DashPayload } from '../../nav/types';
import { formatClock, formatDistance } from '../../format';
import * as C from './crypto';
import * as P from './protocol';
import { useTelemetry } from '../telemetry';

export type SessionState = 'idle' | 'handshaking' | 'ready' | 'failed';

const poolKey = (id: string) => `rl.bccu.pool.${id}`;
export const loadPool = (id: string): Uint8Array[] | null => {
  try {
    const s = localStorage.getItem(poolKey(id));
    const keys = s?.split(',').map(C.fromHex);
    return keys && keys.length === 16 && keys.every((k) => k.length === 16) ? keys : null;
  } catch { return null; }
};
const savePool = (id: string, keys: Uint8Array[]) => { try { localStorage.setItem(poolKey(id), keys.map(C.toHex).join(',')); } catch { /* private mode */ } };
export const forgetPool = (id: string) => { try { localStorage.removeItem(poolKey(id)); } catch { /* ignore */ } };

export interface SessionOpts {
  backend: BleBackend;
  deviceId: string;
  onState?: (s: SessionState, msg?: string) => void;
  log?: (m: string) => void;
  /** injectable for tests */
  rnd?: (n: number) => Uint8Array;
  timeoutMs?: number;
  leftHandTraffic?: boolean;
  /** how many handshakes in a row have stalled for this bike: after a stall, stop trusting the stored keys */
  attempt?: number;
  /** several display writes failed in a row: the link is dead even if Bluetooth says connected */
  onLinkLost?: (why: string) => void;
  /**
   * How to switch the TFT into guidance after the handshake.
   * 'original' (default) = exactly what RideLink's first build sent, which showed directions on the rider's 250 Duke:
   *   NAVIGATION_STATE [03 FF] straight after authentication, nothing else.
   * 'standard' = Navigator Gen3 / KTMnav order (field-tested): subscribe 0103 + 070b, then NAVIGATION_STATE [03 FF].
   * 'alt' = RideConnect's variant: additionally 070C ← 0x64, then NAVIGATION_STATE [03 31], [03 32].
   */
  navStart?: 'original' | 'standard' | 'alt';
  /** ask the bike for RPM/gear/temps after linking (off by default: the original working build never did this) */
  liveEngine?: boolean;
  /**
   * Reuse the key pool saved from an earlier pairing (fewer prompts). Off by default: a saved pool goes stale when
   * another app (the official KTM app) pairs with the dash; the handshake still "succeeds" but the dash can't read
   * our display writes, so nothing shows. Fresh keys every time is what the first, working build did.
   */
  reuseKeys?: boolean;
  /** shown on the TFT right after linking (like Navigator Gen3's greeting) */
  greetName?: string;
  /** live counters for the self-check shown on the Connect card */
  onStats?: (s: LinkStats) => void;
}

export interface LinkStats { keys: 'fresh' | 'saved' | 'none'; ok: number; failed: number; lastError: string }

export class BccuSession {
  state: SessionState = 'idle';
  private tempIv: Uint8Array | null = null;
  private tempSecret: Uint8Array | null = null;
  private keys: Uint8Array[] | null = null;
  private active: Uint8Array | null = null;
  private recoveries = 0;
  private m1: string | null = null;
  stats: LinkStats = { keys: 'none', ok: 0, failed: 0, lastError: '' };
  private emitStats() { this.o.onStats?.({ ...this.stats }); }
  private writeFails = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: { ch: string; data: Uint8Array; svc: string; key: string }[] = [];
  private sid = 0;
  private pumping = false;
  private last = new Map<string, string>();
  private rnd: (n: number) => Uint8Array;

  constructor(private o: SessionOpts) { this.rnd = o.rnd ?? C.randomBytes; }

  private log(m: string) { this.o.log?.(`[dash] ${m}`); }
  private set(s: SessionState, msg?: string) { this.state = s; this.o.onState?.(s, msg); }

  async start() {
    this.reset();
    this.recoveries = this.o.attempt ?? 0;
    this.set('handshaking');
    const { backend, deviceId } = this.o;
    await backend.subscribe(deviceId, P.SVC_MAIN, P.CH.AUTH_REQUEST, (v) => { void this.onAuth(v).catch((e) => this.log(`auth error: ${e?.message ?? e}`)); });
    const known = !!this.o.reuseKeys && !!loadPool(deviceId); // fresh keys may need an "add device" approval: allow the long budget
    const budget = this.o.timeoutMs ?? (known ? 25_000 : 75_000);
    this.timer = setTimeout(() => {
      if (this.state !== 'ready') {
        this.recoveries++;
        this.set('failed', known
          ? 'The dashboard did not finish the handshake. Switch the bike off and on, then try again.'
          : 'The dashboard did not accept this phone. On the bike, approve the “add device” prompt, then try again. RideLink cannot skip it.');
      }
    }, budget);
    this.log(known ? 'Waiting for dashboard (known phone)…' : 'Waiting for dashboard (first pairing: approve on the bike)…');
  }

  stop() {
    if (this.active && useTelemetry.getState().status === 'live') {
      // best effort: tell the bike to stop streaming
      const data = C.encryptData(P.telemetryControl(this.nextSid(), P.TELEMETRY_STOP), this.active, this.tempIv!);
      this.o.backend.write(this.o.deviceId, P.SVC_PRPC, P.PRPC.REQUEST, data).catch(() => {});
    }
    if (useTelemetry.getState().source === 'bike') useTelemetry.getState().reset();
    this.reset(); this.set('idle');
  }
  private reset() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null; this.tempIv = this.tempSecret = this.keys = this.active = null;
    this.queue = []; this.last.clear(); this.m1 = null; this.writeFails = 0; this.stats = { keys: 'none', ok: 0, failed: 0, lastError: '' };
  }

  /** Rewrite every display slot on the next send (heals a dropped/blanked dash screen). */
  refresh() {
    if (this.state !== 'ready') return;
    this.last.clear();
    if ((this.o.navStart ?? 'original') !== 'original') this.startGuidance();
  }

  private async replyControl(cmd: number) {
    if (!this.tempIv || !this.tempSecret) return;
    const msg = C.buildControlMessage(cmd, this.rnd);
    await this.o.backend.write(this.o.deviceId, P.SVC_MAIN, P.CH.AUTH_REPLY, C.encryptControl(msg, this.tempSecret, this.tempIv));
  }

  /** Public for tests: feed one message received on AUTH_REQUEST. */
  async onAuth(value: Uint8Array) {
    // The dash sometimes sends its opening nonce again ("round 1 repeat", seen by other Gen-3 apps on real bikes).
    // Treating it as an encrypted control block stalls the handshake until timeout: restart the exchange instead.
    if (this.tempIv && this.m1 && value.length >= 16 && C.toHex(value.slice(0, 16)) === this.m1) {
      this.log('Dashboard repeated its opening nonce: restarting the key exchange');
      this.tempIv = this.tempSecret = null;
    }
    if (!this.tempIv || !this.tempSecret) {
      if (value.length < 16) return;
      const m1 = value.slice(0, 16);
      this.m1 = C.toHex(m1);
      const m2 = this.rnd(16);
      const { iv, secret } = C.computeTempIvAndSecret(m1, m2);
      this.tempIv = iv; this.tempSecret = secret;
      this.log('Received bike nonce, replying');
      await this.o.backend.write(this.o.deviceId, P.SVC_MAIN, P.CH.AUTH_REPLY, m2);
      return;
    }
    const dec = C.decryptControl(value, this.tempSecret, this.tempIv);
    if (dec.length < 3) return;
    const cmd = dec[2];
    if (cmd === P.CMD_HELLO) {
      const pool = this.o.reuseKeys ? loadPool(this.o.deviceId) : null;
      if (pool && this.recoveries === 0) {
        this.keys = pool;
        this.stats.keys = 'saved'; this.emitStats();
        this.log('HELLO: reusing stored key pool');
        await this.replyControl(P.CMD_GENERATE_KEYS);
      } else {
        this.log('HELLO: echoing; the dashboard decides whether to prompt');
        await this.replyControl(P.CMD_HELLO);
      }
    } else if (cmd === P.CMD_GENERATE_KEYS) {
      this.log('GENERATE_KEYS: deriving fresh session keys from the dashboard');
      this.stats.keys = 'fresh'; this.emitStats();
      this.keys = C.deriveSessionKeys(dec, C.buildMirrored(dec), this.tempIv, this.tempSecret);
      savePool(this.o.deviceId, this.keys);
      await this.replyControl(2);
    } else if (cmd >= 16 && cmd <= 31) {
      const idx = cmd & 0x0f;
      if (!this.keys) { this.log(`Key index ${idx} requested but no key pool`); return; }
      this.active = this.keys[idx];
      await this.replyControl(P.CMD_KEY_ACK_BASE | idx);
      if (this.state !== 'ready') {
        if (this.timer) clearTimeout(this.timer);
        this.recoveries = 0;
        this.set('ready');
        this.log(`Authenticated (key ${idx})`);
        void this.afterAuth();
      }
    }
  }

  /** Same steps, same order as the Gen-3 apps that work on real bikes. */
  private async afterAuth() {
    const { backend, deviceId } = this.o;
    const mode = this.o.navStart ?? 'original';
    if (mode === 'original') {
      this.startGuidance();
      this.greet();
      if (this.o.liveEngine) setTimeout(() => void this.startTelemetry(), 3000);
      return;
    }
    try { await backend.subscribe(deviceId, P.SVC_RCM, P.CH_RCM, () => {}); this.log('Listening to the handlebar remote (0103)'); }
    catch (e: any) { this.log(`Handlebar remote not offered: ${e?.message ?? e}`); }
    try { await backend.subscribe(deviceId, P.SVC_MAIN, P.CH.TBT_NAV_REQUEST, (v) => this.log(`Dashboard nav request (${v.length} bytes)`)); this.log('Listening for dashboard navigation requests (070b)'); }
    catch (e: any) { this.log(`070b not offered: ${e?.message ?? e}`); }
    this.startGuidance();
    this.greet();
    if (this.o.liveEngine) setTimeout(() => void this.startTelemetry(), 3000); // probes later, rider-visible writes first (as KTMnav does)
  }

  private greetTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Connect greeting, as Navigator Gen3 does: START icon + "Hi <name>!" in the guidance area, plus a bottom banner.
   * Also a live test: if the banner shows but not the guidance area, the TFT reads us but keeps its navigation view off.
   */
  greet() {
    const F = P.Visibility.FULL, OFF = P.Visibility.OFF;
    const hi = this.o.greetName?.trim() ? `Hi ${this.o.greetName.trim()}!` : 'RideLink ready';
    this.slot(P.CH.TURN_ICON, P.turnIconPayload(P.Icon.START, F));
    this.slot(P.CH.TURN_ROAD, P.labelPayload(hi, P.MAX.ROAD, F));
    this.slot(P.CH.TURN_DISTANCE, P.labelPayload('', P.MAX.DISTANCE, OFF));
    this.write(P.CH.NOTIFICATION, P.notificationPayload('RideLink linked', 6), P.SVC_MAIN, false);
    if (this.greetTimer) clearTimeout(this.greetTimer);
    // clear after 6 s unless navigation has already replaced it
    this.greetTimer = setTimeout(() => {
      if (this.last.get(P.CH.TURN_ICON) === C.toHex(P.turnIconPayload(P.Icon.START, F))) this.send({ kind: 'idle' } as any);
    }, 6000);
  }

  /** bottom banner on the TFT (070a) */
  banner(text: string, icon = 6) { if (this.state === 'ready') this.write(P.CH.NOTIFICATION, P.notificationPayload(text, icon), P.SVC_MAIN, false); }

  /** Tell the dash that turn-by-turn guidance is on (repeated by refresh()). */
  private startGuidance() {
    if (this.o.navStart === 'alt') {
      this.write(P.CH.TBT_NAV_RESPONSE, Uint8Array.of(0x64), P.SVC_MAIN, false);
      this.write(P.CH.NAVIGATION_STATE, Uint8Array.of(0x03, 0x31), P.SVC_MAIN, false);
      this.write(P.CH.NAVIGATION_STATE, Uint8Array.of(0x03, 0x32), P.SVC_MAIN, false);
    } else {
      this.write(P.CH.NAVIGATION_STATE, P.navigationStatePayload(true, true));
    }
  }

  /** Nav slots are de-duplicated (only the newest value matters); RPC requests must all be sent. */
  private write(ch: string, payload: Uint8Array, svc = P.SVC_MAIN, dedupe = true): boolean {
    if (!this.active || !this.tempIv) return false;
    const data = C.encryptData(payload, this.active, this.tempIv);
    const key = dedupe ? ch : `${ch}#${Math.random()}`;
    const i = this.queue.findIndex((q) => q.key === key);
    if (i >= 0) this.queue[i] = { ch, data, svc, key }; else this.queue.push({ ch, data, svc, key });
    void this.pump();
    return true;
  }

  /**
   * Ask the bike to stream RPM, gear, wheel speed, coolant, fuel and battery (read-only).
   * Bikes without the engine-data service simply report "unsupported"; navigation is unaffected.
   */
  async startTelemetry() {
    const tel = useTelemetry.getState();
    tel.set({ status: 'waiting', source: null });
    const { backend, deviceId } = this.o;
    try {
      await backend.subscribe(deviceId, P.SVC_PRPC, P.PRPC.NOTIFICATION, (v) => this.onTelemetry(v));
    } catch {
      this.log('This bike does not offer live engine data (no PRPC service).');
      tel.set({ status: 'unsupported' });
      return;
    }
    try { await backend.subscribe(deviceId, P.SVC_PRPC, P.PRPC.RESPONSE, () => {}); } catch { /* optional */ }
    for (const [id, dp] of Object.entries(P.DATAPOINTS)) {
      this.write(P.PRPC.REQUEST, P.telemetryConfigure(this.nextSid(), Number(id), dp.rateMs), P.SVC_PRPC, false);
    }
    this.write(P.PRPC.REQUEST, P.telemetryControl(this.nextSid(), P.TELEMETRY_START), P.SVC_PRPC, false);
    this.log('Requested live RPM / gear / speed from the bike');
  }
  private nextSid() { this.sid = (this.sid + 1) & 0xff; return this.sid; }

  /** Public for tests. */
  onTelemetry(value: Uint8Array) {
    if (!this.active || !this.tempIv) return;
    let dec: Uint8Array;
    try { dec = C.decryptData(value, this.active, this.tempIv); } catch { return; }
    const vals = P.parseTelemetry(dec);
    if (!vals.length) return;
    const patch: Record<string, number> = {};
    for (const { id, value: x } of vals) patch[P.DATAPOINTS[id].key] = Math.round(x * 10) / 10;
    useTelemetry.getState().set({ ...patch, source: 'bike', status: 'live' });
  }

  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length) {
        const q = this.queue.shift()!;
        try { await this.o.backend.write(this.o.deviceId, q.svc, q.ch, q.data); this.writeFails = 0; this.stats.ok++; this.emitStats(); }
        catch (e: any) {
          this.log(`write failed: ${e?.message ?? e}`);
          this.stats.failed++; this.stats.lastError = String(e?.message ?? e); this.emitStats();
          // forget what we think the dash shows, so this slot is written again next time instead of left stale
          this.last.delete(q.ch);
          if (++this.writeFails >= 3 && this.state === 'ready') { this.queue = []; this.o.onLinkLost?.(`${this.writeFails} writes failed`); }
        }
      }
    } finally { this.pumping = false; }
  }

  private slot(ch: string, bytes: Uint8Array) {
    const k = C.toHex(bytes);
    if (this.last.get(ch) === k) return;
    if (this.write(ch, bytes)) this.last.set(ch, k); // not sent (keys changing) → try again next time
  }

  /** Map a RideLink payload onto the dash's centre-screen slots; only changed slots are written. */
  send(p: DashPayload) {
    if (this.state !== 'ready') return;
    const F = P.Visibility.FULL, OFF = P.Visibility.OFF;
    if (p.kind === 'idle') {
      this.slot(P.CH.TURN_ICON, P.turnIconPayload(P.Icon.UNDEFINED, OFF));
      this.slot(P.CH.TURN_DISTANCE, P.labelPayload('', P.MAX.DISTANCE, OFF));
      this.slot(P.CH.TURN_ROAD, P.labelPayload('', P.MAX.ROAD, OFF));
      this.slot(P.CH.ETA, P.labelPayload('', P.MAX.ETA, OFF));
      this.slot(P.CH.REMAINING_DISTANCE, P.labelPayload('', P.MAX.REMAINING, OFF));
      return;
    }
    if (p.kind === 'arrived') {
      this.slot(P.CH.TURN_ICON, P.turnIconPayload(P.Icon.END, F));
      this.slot(P.CH.TURN_DISTANCE, P.labelPayload('', P.MAX.DISTANCE, OFF));
      this.slot(P.CH.TURN_ROAD, P.labelPayload('Arrived', P.MAX.ROAD, F));
      return;
    }
    if (p.kind === 'rerouting') {
      this.slot(P.CH.TURN_ROAD, P.labelPayload('Rerouting', P.MAX.ROAD, F));
      return;
    }
    this.slot(P.CH.TURN_ICON, P.turnIconPayload(P.iconFor(p.maneuver, this.o.leftHandTraffic ?? true), F));
    this.slot(P.CH.TURN_DISTANCE, P.labelPayload(formatDistance(p.distanceToTurnM), P.MAX.DISTANCE, F));
    this.slot(P.CH.TURN_ROAD, P.labelPayload(p.roadName || '', P.MAX.ROAD, F));
    this.slot(P.CH.ETA, P.labelPayload(formatClock(new Date(p.etaMs)), P.MAX.ETA, F));
    this.slot(P.CH.REMAINING_DISTANCE, P.labelPayload(formatDistance(p.remainingDistanceM), P.MAX.REMAINING, F));
  }
}
