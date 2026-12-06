/**
 * Hands-free dashboard link, built on what other Gen-3 dashboard apps learned on real bikes:
 *  - the TFT handshake starts the moment Bluetooth connects (no button);
 *  - a handshake that stalls cannot be rescued on the same link: drop it completely and reconnect, so the dash
 *    starts over with a fresh opening nonce. Retry after 15 s, then every 45 s, with no limit (hammering a
 *    booting dash can make it show its "add device" prompt again);
 *  - if display writes keep failing, the link is dead even if Bluetooth says connected: same recovery;
 *  - connect on app open, on return to the app, and keep looking while disconnected.
 * Turn off with Connect → "Connect to the bike automatically".
 */
import { useBle } from './store';
import { ktmGen3, useDashLink } from './dashLink';
import { isNative } from '../native/platform';

export const autoDashOn = () => localStorage.getItem('rl.autoDash') !== '0';
export const setAutoDash = (on: boolean) => localStorage.setItem('rl.autoDash', on ? '1' : '0');

const COOLDOWN_FIRST = 15_000, COOLDOWN_LATER = 45_000;
let recovering = false;

/** Fully drop the Bluetooth link and come back with a fresh one (fresh handshake). */
async function recover(why: string) {
  if (recovering) return;
  recovering = true;
  const ble = useBle.getState();
  const id = ble.deviceId;
  const wait = ktmGen3.stalls <= 1 ? COOLDOWN_FIRST : COOLDOWN_LATER;
  useBle.setState((s) => ({ log: [`${new Date().toLocaleTimeString()}  [dash] ${why}: dropping the link, fresh connection in ${wait / 1000} s (pairing kept)`, ...s.log].slice(0, 80) }));
  ktmGen3.stop();
  ble.disconnect();
  await new Promise((r) => setTimeout(r, wait));
  recovering = false;
  if (!autoDashOn()) return;
  if (id) await useBle.getState().reconnect(id); else await useBle.getState().autoConnect();
}

/** Fresh link = fresh handshake: drop Bluetooth and reconnect (a 2nd handshake on the same link can stall). */
export function relink(forgetKeys = false) {
  if (forgetKeys) { ktmGen3.forget(); ktmGen3.stalls = 0; }
  const id = useBle.getState().deviceId;
  ktmGen3.stop(); useBle.getState().disconnect();
  setTimeout(() => { if (id) void useBle.getState().reconnect(id); else void useBle.getState().autoConnect(true); }, 1500);
}

let started = false;
export function startAutoDash() {
  if (started || !isNative) return; started = true;

  // 1) Bluetooth connected → handshake straight away
  let prev = useBle.getState().state;
  const link = async () => {
    if (useBle.getState().state !== 'connected' || ktmGen3.state === 'ready' || ktmGen3.state === 'handshaking') return;
    try { await ktmGen3.start(); } catch { /* reported through the link state */ }
  };
  useBle.subscribe((s) => {
    if (s.state === 'connected' && prev !== 'connected') setTimeout(link, 2000);
    if (s.state !== 'connected' && prev === 'connected' && ktmGen3.state !== 'idle' && !recovering) ktmGen3.stop(); // the drop handler reconnects; relink then
    prev = s.state;
  });
  // 2) handshake stalled → drop + fresh link (unlimited, paced)
  useDashLink.subscribe((d, before) => { if (d.state === 'failed' && before.state !== 'failed' && useBle.getState().state === 'connected') void recover('Handshake stalled'); });
  // 3) writes failing on a "connected" link → same
  ktmGen3.onLinkLost = (why) => void recover(`Dashboard stopped answering (${why})`);
  // navigation started while not linked → try now instead of waiting for the next round
  window.addEventListener('rl:need-dash', () => { if (useBle.getState().state === 'connected') void link(); else void tryConnect(); });

  // 4) connect on open, on return to the app, and every 20 s while disconnected
  let busy = false;
  const tryConnect = async () => {
    if (busy || recovering || !autoDashOn() || document.hidden) return;
    busy = true;
    try { await useBle.getState().autoConnect(); } finally { busy = false; }
  };
  setTimeout(tryConnect, 1200);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void tryConnect(); });
  setInterval(() => { const st = useBle.getState().state; if (st === 'idle' || st === 'error') void tryConnect(); }, 20_000);
}
