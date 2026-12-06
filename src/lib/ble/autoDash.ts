/**
 * Hands-free dashboard: when the app opens (and whenever it comes back to the foreground) it connects to your
 * bike by itself, and as soon as Bluetooth is connected it runs the dashboard handshake, so directions reach the
 * TFT without visiting the Connect page. Turn off with Settings → "Connect to the bike automatically".
 */
import { useBle } from './store';
import { ktmGen3 } from './dashLink';
import { isNative } from '../native/platform';

export const autoDashOn = () => localStorage.getItem('rl.autoDash') !== '0';
export const setAutoDash = (on: boolean) => localStorage.setItem('rl.autoDash', on ? '1' : '0');

let started = false;
export function startAutoDash() {
  if (started || !isNative) return; started = true;

  // 1) Bluetooth connected → dashboard handshake (retried twice: the dash sometimes needs a moment after connect)
  let prev = useBle.getState().state, tries = 0;
  const link = async () => {
    if (useBle.getState().state !== 'connected' || ktmGen3.state === 'ready' || ktmGen3.state === 'handshaking') return;
    try { await ktmGen3.start(); } catch { /* reported in the link state */ }
    if ((ktmGen3.state as string) !== 'ready' && tries++ < 2) setTimeout(link, 4000 * tries);
  };
  useBle.subscribe((s) => {
    if (s.state === 'connected' && prev !== 'connected') { tries = 0; setTimeout(link, 600); }
    if (s.state !== 'connected' && prev === 'connected' && ktmGen3.state !== 'idle') ktmGen3.stop(); // relink after the drop
    prev = s.state;
  });

  // 2) connect on open, on return to the app, and every 30 s while not connected (a bike that was off is found when switched on)
  let busy = false;
  const tryConnect = async () => {
    if (busy || !autoDashOn() || document.hidden) return;
    busy = true;
    try { await useBle.getState().autoConnect(); } finally { busy = false; }
  };
  setTimeout(tryConnect, 1200);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void tryConnect(); });
  setInterval(() => { if (useBle.getState().state === 'idle' || useBle.getState().state === 'error') void tryConnect(); }, 30_000);
}
