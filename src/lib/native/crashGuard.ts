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
  const beat = () => { if (document.hidden) return; try { localStorage.setItem(ALIVE, String(Date.now())); localStorage.setItem('rl.cleanExit', '0'); } catch { /* full */ } };
  beat();
  setInterval(beat, 3000);
  // a real background/close is not a crash: the next launch shows the intro as normal
  const mark = (v: string) => { try { localStorage.setItem('rl.cleanExit', v); } catch { /* */ } };
  window.addEventListener('pagehide', () => mark('1'));
  // going to the home screen / app switcher is not a crash either (closing it from there then reopening is a normal launch)
  document.addEventListener('visibilitychange', () => { if (document.hidden) mark('1'); else beat(); });
}

export function saveResume(r: NavResume | null) {
  try { r ? localStorage.setItem(RESUME, JSON.stringify(r)) : localStorage.removeItem(RESUME); } catch { /* */ }
}
export function readResume(maxAgeMs = 30 * 60_000): NavResume | null {
  try { const r = JSON.parse(localStorage.getItem(RESUME) ?? 'null') as NavResume | null; return r && Date.now() - r.ts < maxAgeMs ? r : null; } catch { return null; }
}

/**
 * If iOS closed the view while the 3D (vector) map was in use, switch to the light map, which needs
 * a fraction of the memory, so it cannot happen again in a loop. The rider can switch back in Settings.
 */
export const switchedToLite = (() => {
  if (!recoveredLaunch) return false;
  try {
    const renderer = localStorage.getItem('rl.mapRenderer') || 'vector';
    const log = JSON.parse(localStorage.getItem('rl.crashLog') ?? '[]') as { t: number; renderer: string; trail: string[] }[];
    log.unshift({ t: Date.now(), renderer, trail: JSON.parse(localStorage.getItem('rl.trail') ?? '[]') });
    localStorage.setItem('rl.crashLog', JSON.stringify(log.slice(0, 5)));
    // (the 3D map is never swapped for the simple one any more: the rider wants 3D always)
  } catch { /* */ }
  return false;
})();

/** Short trail of what happened before a reload (screens, taps), shown in Settings → Diagnostics. */
export function crumb(s: string) {
  try {
    const t = JSON.parse(localStorage.getItem('rl.trail') ?? '[]') as string[];
    t.push(`${new Date().toLocaleTimeString()} ${s}`);
    localStorage.setItem('rl.trail', JSON.stringify(t.slice(-15)));
  } catch { /* */ }
}
export const crashLog = () => { try { return JSON.parse(localStorage.getItem('rl.crashLog') ?? '[]') as { t: number; renderer: string; trail: string[] }[]; } catch { return []; } };

// One-time: earlier builds switched to the simple map by themselves and saved it. Put the 3D map back.
try { if (localStorage.getItem('rl.map3d') !== '1') { localStorage.setItem('rl.mapRenderer', 'vector'); localStorage.setItem('rl.map3d', '1'); } } catch { /* */ }
