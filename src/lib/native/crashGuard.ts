/**
 * iOS can quietly close the app's web view when the phone is short of memory (heavy map work at 3x resolution).
 * The app then reloads from scratch — it looked like a "restart". This keeps a heartbeat: if the web view comes back
 * within seconds of being alive, it was such a reload, so we skip the intro and put the route / ride back as it was.
 */
import type { Place } from '../nav/types';

const ALIVE = 'rl.alive', RESUME = 'rl.navResume';
export interface NavResume { dest: Place; via: Place[]; selected: number; navigating: boolean; simulating: boolean; ts: number }

const last = Number(localStorage.getItem(ALIVE) ?? 0);
const cleanExit = localStorage.getItem('rl.cleanExit') === '1';
/** true when this launch is the web view coming back after iOS closed it */
export const recoveredLaunch = !cleanExit && last > 0 && Date.now() - last < 30_000;

export function startHeartbeat() {
  const beat = () => { try { localStorage.setItem(ALIVE, String(Date.now())); localStorage.setItem('rl.cleanExit', '0'); } catch { /* full */ } };
  beat();
  setInterval(beat, 3000);
  // a real background/close is not a crash: the next launch shows the intro as normal
  window.addEventListener('pagehide', () => { try { localStorage.setItem('rl.cleanExit', '1'); } catch { /* */ } });
}

export function saveResume(r: NavResume | null) {
  try { r ? localStorage.setItem(RESUME, JSON.stringify(r)) : localStorage.removeItem(RESUME); } catch { /* */ }
}
export function readResume(maxAgeMs = 30 * 60_000): NavResume | null {
  try { const r = JSON.parse(localStorage.getItem(RESUME) ?? 'null') as NavResume | null; return r && Date.now() - r.ts < maxAgeMs ? r : null; } catch { return null; }
}
