/**
 * Navigation on the Lock Screen and in the Dynamic Island (iOS Live Activity), like Uber / Google Maps.
 * Reads the navigation state (never changes it) and sends a small summary to the native widget.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useNav } from '../../state/nav';
import { useSettings } from '../../state/settings';
import { useDashLink } from '../ble/dashLink';
import { formatClock, formatDistance, formatDuration } from '../format';
import { symbolFor } from './laSymbols';
export { symbolFor };

export interface LaState {
  symbol: string; distance: string; road: string; eta: string; remain: string;
  thenSymbol: string; thenDistance: string; progress: number; phase: 'nav' | 'now' | 'rerouting' | 'arrived'; tft: boolean;
}
interface Plugin {
  available(): Promise<{ available: boolean }>;
  start(o: { destination: string; state: LaState }): Promise<{ started: boolean; reason?: string }>;
  update(o: { state: LaState }): Promise<void>;
  end(o: { state?: LaState; now?: boolean }): Promise<void>;
  takeCommand(): Promise<{ cmd?: string; q?: string }>;
  addListener(e: 'action', f: (d: { action: string }) => void): Promise<PluginListenerHandle>;
}
const LA = registerPlugin<Plugin>('LiveActivity');
/** iOS: a Siri / Shortcuts request waiting for the app (see siri.ts) */
export const takeSiriCommand = () => LA.takeCommand();

/** What the Live Activity shows right now (exported for tests) */
export function laState(): LaState | null {
  const n = useNav.getState();
  const s = n.snapshot;
  const route = n.routes[Math.max(0, n.selected)];
  if (!route) return null;
  const units = useSettings.getState().units;
  const next = route.steps[s.stepIndex + 1];
  const then = route.steps[s.stepIndex + 2];
  const gap = then && next ? Math.max(0, then.startAlongM - next.startAlongM) : Infinity;
  const total = s.traveledM + s.remainingDistanceM;
  const phase: LaState['phase'] = s.status === 'arrived' ? 'arrived' : s.status === 'rerouting' ? 'rerouting' : s.distanceToTurnM < 40 ? 'now' : 'nav';
  return {
    symbol: symbolFor(s.nextManeuver),
    distance: formatDistance(s.distanceToTurnM, units),
    road: s.nextRoad || n.destination?.name || '',
    eta: formatClock(new Date(s.etaMs || Date.now())),
    remain: `${formatDuration(s.remainingDurationS)} · ${formatDistance(s.remainingDistanceM, units)}`,
    thenSymbol: gap < 500 ? symbolFor(then?.maneuver) : '',
    thenDistance: gap < 500 ? formatDistance(gap, units) : '',
    progress: total > 0 ? Math.min(1, s.traveledM / total) : 0,
    phase,
    tft: useDashLink.getState().state === 'ready',
  };
}

let started = false;
export function startLiveActivity() {
  if (started || !Capacitor.isNativePlatform()) return;
  started = true;
  let running = false, last = '', lastAt = 0, timer: ReturnType<typeof setTimeout> | undefined;

  const push = () => {
    const st = laState(); if (!st) return;
    const key = JSON.stringify({ ...st, progress: Math.round(st.progress * 50) });
    if (key === last) return;
    // iOS rate-limits updates: at most one every 2 s, the latest one wins
    const wait = 2000 - (Date.now() - lastAt);
    if (wait > 0) { clearTimeout(timer); timer = setTimeout(push, wait); return; }
    last = key; lastAt = Date.now();
    void LA.update({ state: st }).catch(() => {});
  };

  useNav.subscribe((n, prev) => {
    const nav = n.mode === 'navigating', was = prev.mode === 'navigating';
    if (nav && !was) {
      const st = laState(); if (!st) return;
      running = true; last = ''; lastAt = Date.now();
      void LA.start({ destination: n.destination?.name ?? '', state: st }).catch(() => { running = false; });
    } else if (!nav && was && running) {
      running = false; clearTimeout(timer);
      const arrived = prev.snapshot.status === 'arrived';
      const st = laState();
      void LA.end(arrived && st ? { state: { ...st, phase: 'arrived' } } : { now: true }).catch(() => {});
    } else if (nav && running && n.snapshot !== prev.snapshot) push();
  });
  useDashLink.subscribe(() => { if (running) push(); });

  // the Live Activity's buttons: Share / Mute / End
  void LA.addListener('action', ({ action }) => {
    if (action === 'end' && useNav.getState().mode === 'navigating') { useNav.getState().stop(true); useNav.setState({ destination: null, via: [], routes: [], error: null, mode: 'idle' }); }
    else if (action === 'mute') { const s = useSettings.getState(); s.set('voice', !s.voice); }
    else if (action === 'share') window.dispatchEvent(new Event('rl:share-trip'));
  }).catch(() => {});
}
