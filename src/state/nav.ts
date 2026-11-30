import { create } from 'zustand';
import type { LatLng } from '../lib/geo';
import { bearing, destination as dest, haversine } from '../lib/geo';
import { NavEngine, type Fix } from '../lib/nav/engine';
import { RouteSimulator } from '../lib/nav/simulator';
import { demoLoop, routeFromWaypoints } from '../lib/nav/synthetic';
import { EMPTY_SNAPSHOT, type NavSnapshot, type Place, type Route } from '../lib/nav/types';
import { computeRoutes } from '../lib/maps/routes';
import { hasMapsKey } from '../lib/maps/loader';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { speak } from '../lib/nav/voice';
import { isNative } from '../lib/native/platform';
import { nativeWatcherActive, startBackgroundFixes, stopBackgroundFixes } from '../lib/native/location';
import { simulatedTft, companion, ktmGen3 } from '../lib/ble/dashLink';
import { useSettings } from './settings';
import { uid } from '../lib/format';
import type { Trip } from '../lib/data/types';

interface NavStore {
  position: LatLng | null;
  gpsError: string | null;
  destination: Place | null;
  via: Place[];
  routes: Route[];
  selected: number;
  loading: boolean;
  error: string | null;
  mode: 'idle' | 'preview' | 'navigating';
  simulating: boolean;
  simSpeed: number;
  snapshot: NavSnapshot;
  startedAt: number;
  maxSpeed: number;
  /** a finished trip waiting to be persisted by <App> (so it is saved even if the user left the Navigate tab) */
  pendingTrip: Trip | null;
  ackTrip(): void;

  watchLocation(): () => void;
  plan(to: Place, via?: Place[]): Promise<void>;
  planDemoLoop(): void;
  select(i: number): void;
  start(opts?: { simulate?: boolean }): void;
  stop(save?: boolean): void;
  setSimSpeed(kmh: number): void;
  nudge(): void;
  clear(): void;
  addVia(p: Place): Promise<void>;
  removeVia(i: number): Promise<void>;
}

const engine = new NavEngine();
let sim: RouteSimulator | null = null;
let geoWatch: number | null = null;
let wakeLock: WakeLockSentinel | null = null;
let lastDashSent = 0;
let lastSpeedAlert = 0;
let rerouting = false;

const origin = (s: { position: LatLng | null }) => s.position ?? DEFAULT_CENTRE;

/** Offline stand-in used only when no Google key exists. Two plausible dog-leg routes, clearly labelled synthetic. */
function syntheticRoutes(from: LatLng, to: LatLng): Route[] {
  const b = bearing(from, to);
  const d = haversine(from, to);
  const make = (side: number, id: string, name: string) => {
    const p1 = dest(from, b + side * 35, d * 0.45);
    const p2 = dest(from, b - side * 25, d * 0.8);
    return { ...routeFromWaypoints([from, p1, p2, to], { id, summary: name, names: ['Synthetic Rd', 'Test Lane', 'Sample Ave'] }) };
  };
  return [make(1, 's1', 'Synthetic route A'), make(-1, 's2', 'Synthetic route B')];
}

export const useNav = create<NavStore>((set, get) => {
  function pushDash() {
    const now = Date.now();
    if (now - lastDashSent < 800) return;
    lastDashSent = now;
    const p = engine.toDashPayload();
    simulatedTft.send(p);
    if (companion.available()) companion.send(p);
    if (ktmGen3.available()) ktmGen3.send(p);
  }

  engine.subscribe(async (snap, ev) => {
    set({ snapshot: snap, maxSpeed: Math.max(get().maxSpeed, snap.speedKmh) });
    pushDash();
    const st = useSettings.getState();
    if (ev?.type === 'announce') speak(ev.text);
    if (ev?.type === 'arrived') { const ap = engine.toDashPayload(); simulatedTft.send(ap); if (ktmGen3.available()) ktmGen3.send(ap); get().stop(true); }
    if (st.speedAlertKmh > 0 && snap.speedKmh > st.speedAlertKmh && Date.now() - lastSpeedAlert > 20000) {
      lastSpeedAlert = Date.now();
      speak('Speed alert. Please slow down.');
    }
    if (ev?.type === 'reroute' && !rerouting) {
      rerouting = true;
      speak('Rerouting');
      try {
        const d = get().destination!;
        let r: Route;
        if (hasMapsKey) {
          const rs = await computeRoutes({ origin: ev.from, destination: d.location, alternatives: false, preferTwoWheeler: st.preferTwoWheeler, avoidHighways: st.avoidHighways, avoidTolls: st.avoidTolls, avoidFerries: st.avoidFerries });
          r = rs[0];
        } else r = syntheticRoutes(ev.from, d.location)[0];
        set({ routes: [r], selected: 0, error: null });
        engine.replaceRoute(r);
        sim?.setRoute(r, null);
        sim?.returnToRoute();
      } catch (e: any) {
        set({ error: `Reroute failed: ${e.message}` });
        speak('Unable to reroute. Check your connection.');
      } finally { rerouting = false; }
    }
  });

  async function acquireWake() {
    try { wakeLock = (await navigator.wakeLock?.request('screen')) ?? null; } catch { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && get().mode === 'navigating') acquireWake();
  });

  const onFix = (fix: Fix) => {
    set({ position: fix.pos });
    if (get().mode === 'navigating') engine.update(fix);
  };

  return {
    position: null, gpsError: null, destination: null, via: [], routes: [], selected: 0,
    loading: false, error: null, mode: 'idle', simulating: false, simSpeed: 40,
    snapshot: EMPTY_SNAPSHOT, startedAt: 0, maxSpeed: 0, pendingTrip: null,
    ackTrip: () => set({ pendingTrip: null }),

    watchLocation() {
      if (!('geolocation' in navigator)) { set({ gpsError: 'Geolocation is not available in this browser.' }); return () => {}; }
      if (geoWatch != null) return () => {};
      geoWatch = navigator.geolocation.watchPosition(
        (p) => {
          set({ gpsError: null });
          if (get().simulating || nativeWatcherActive()) return; // simulator / native background watcher own position then
          onFix({ pos: { lat: p.coords.latitude, lng: p.coords.longitude }, speed: p.coords.speed, heading: p.coords.heading, accuracy: p.coords.accuracy, t: p.timestamp });
        },
        (e) => set({ gpsError: e.code === 1 ? 'Location permission denied. Enable location for this site to navigate.' : 'Could not get a GPS fix.' }),
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
      );
      return () => { if (geoWatch != null) navigator.geolocation.clearWatch(geoWatch); geoWatch = null; };
    },

    async plan(to, via = []) {
      set({ destination: to, via, loading: true, error: null, routes: [], selected: 0, mode: 'preview' });
      const st = useSettings.getState();
      const from = origin(get());
      try {
        const routes = hasMapsKey
          ? await computeRoutes({
              origin: from, destination: to.location, via: via.map((v) => v.location),
              preferTwoWheeler: st.preferTwoWheeler, avoidHighways: st.avoidHighways, avoidTolls: st.avoidTolls, avoidFerries: st.avoidFerries,
              units: st.units === 'metric' ? 'METRIC' : 'IMPERIAL',
            })
          : syntheticRoutes(from, to.location);
        set({ routes, loading: false });
      } catch (e: any) {
        set({ loading: false, error: e.message ?? 'Could not calculate a route' });
      }
    },

    planDemoLoop() {
      const c = origin(get());
      const r = demoLoop(c);
      set({ destination: { id: 'demo-loop', name: 'Test loop (synthetic)', address: 'Synthetic route for testing', location: r.path[r.path.length - 1] }, via: [], routes: [r], selected: 0, mode: 'preview', error: null });
    },

    select: (i) => set({ selected: i }),

    start(opts = {}) {
      const route = get().routes[get().selected];
      if (!route) return;
      const simulate = !!opts.simulate;
      set({ mode: 'navigating', simulating: simulate, startedAt: Date.now(), maxSpeed: 0 });
      useSettings.getState().voice; // voice state is read in speak()
      engine.start(route);
      acquireWake();
      // Native shell: switch to OS-level location updates so guidance continues with the screen locked.
      if (isNative && !simulate) startBackgroundFixes(onFix, (m) => set({ gpsError: m }));
      if (simulate) {
        sim?.stop();
        sim = new RouteSimulator(route, onFix, { speedKmh: get().simSpeed, tickMs: 1000, timeScale: 8 });
        sim.start();
      }
    },

    stop(save = true) {
      sim?.stop(); sim = null;
      stopBackgroundFixes();
      wakeLock?.release().catch(() => {}); wakeLock = null;
      const s = get();
      const snap = s.snapshot;
      engine.stop();
      const idle = { kind: 'idle' as const, maneuver: 'DEPART' as const, distanceToTurnM: 0, roadName: '', etaMs: 0, remainingDistanceM: 0, remainingDurationS: 0, speedKmh: 0 };
      simulatedTft.send(idle);
      // on the real dashboard keep "Arrived" visible for a few seconds before blanking
      if (ktmGen3.available()) { if (snap.status === 'arrived') setTimeout(() => ktmGen3.send(idle), 8000); else ktmGen3.send(idle); }
      const wasNav = s.mode === 'navigating';
      set({ mode: 'preview', simulating: false, snapshot: EMPTY_SNAPSHOT });
      if (!save || !wasNav) return;
      const dur = (Date.now() - s.startedAt) / 1000;
      const dKm = (snap.traveledM || 0) / 1000;
      if (dKm < 0.05) return;
      const simScale = s.simulating ? 8 : 1;
      const durationS = dur * simScale;
      set({ pendingTrip: {
        id: uid(), startedAt: s.startedAt, endedAt: Date.now(), destName: s.destination?.name ?? 'Trip',
        distanceKm: +dKm.toFixed(2), durationS: Math.round(durationS),
        avgSpeedKmh: durationS > 0 ? +((dKm / durationS) * 3600).toFixed(1) : 0,
        maxSpeedKmh: Math.round(s.maxSpeed), simulated: s.simulating,
      } });
    },

    setSimSpeed(kmh) { set({ simSpeed: kmh }); if (sim) sim.opts = { ...sim.opts, speedKmh: kmh }; },
    nudge() { sim?.nudgeOffRoute(200); },
    clear() { get().stop(false); set({ destination: null, via: [], routes: [], error: null, mode: 'idle' }); },

    async addVia(p) { const d = get().destination; if (d) await get().plan(d, [...get().via, p]); },
    async removeVia(i) { const d = get().destination; if (d) await get().plan(d, get().via.filter((_, k) => k !== i)); },
  };
});
