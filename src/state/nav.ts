import { create } from 'zustand';
import type { LatLng } from '../lib/geo';
import { bearing, destination as dest, haversine } from '../lib/geo';
import { NavEngine, type Fix } from '../lib/nav/engine';
import { RouteSimulator } from '../lib/nav/simulator';
import { demoLoop, routeFromWaypoints } from '../lib/nav/synthetic';
import { EMPTY_SNAPSHOT, type NavSnapshot, type Place, type Route } from '../lib/nav/types';
import { computeRoutes, NoBikeRouteError } from '../lib/maps/routes';
import { nearby } from '../lib/maps/places';
import { formatClock, formatDuration } from '../lib/format';
import { isDemo } from '../lib/maps/engine';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { speak } from '../lib/nav/voice';
import { isNative } from '../lib/native/platform';
import { nativeWatcherActive, startBackgroundFixes, stopBackgroundFixes } from '../lib/native/location';
import { simulatedTft, companion, ktmGen3 } from '../lib/ble/dashLink';
import { useSettings } from './settings';
import { useTelemetry, simulatedEngine } from '../lib/ble/telemetry';
import { uid } from '../lib/format';
import type { Trip } from '../lib/data/types';

interface NavStore {
  position: LatLng | null;
  /** metres (68% radius) of the last fix */
  accuracy: number | null;
  /** coarse = Wi-Fi/cell-tower quick fix, precise = satellite-quality fix */
  fixQuality: 'none' | 'coarse' | 'precise';
  /** GPS speed in km/h, updated on every fix (also when not navigating) */
  liveSpeedKmh: number;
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
  /** one-shot fast fix (Wi-Fi/cell first), used by the locate button */
  locateNow(): Promise<void>;
  /** add the nearest fuel station as a stop and re-plan */
  addFuelStop(): Promise<string>;
  /** text for sharing the trip/ETA */
  shareText(): string;
}

const engine = new NavEngine();
let sim: RouteSimulator | null = null;
let geoWatch: number | null = null;
let wakeLock: WakeLockSentinel | null = null;
let lastDashSent = 0;
let lastSpeedAlert = 0;
let rerouting = false;

const origin = (s: { position: LatLng | null }) => s.position ?? DEFAULT_CENTRE;
const routeOpts = () => {
  const st = useSettings.getState();
  return {
    preferTwoWheeler: st.preferTwoWheeler, avoidHighways: st.avoidHighways, avoidTolls: st.avoidTolls, avoidFerries: st.avoidFerries,
    trafficAware: st.trafficAware, bikeLegalOnly: st.bikeLegalOnly, units: (st.units === 'metric' ? 'METRIC' : 'IMPERIAL') as 'METRIC' | 'IMPERIAL',
  };
};
const quality = (acc: number | null | undefined): 'coarse' | 'precise' => (acc != null && acc <= 25 ? 'precise' : 'coarse');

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
    const tel = useTelemetry.getState();
    if (get().simulating && tel.source !== 'bike') tel.set({ ...simulatedEngine(snap.speedKmh, st.redlineRpm), wheelKmh: null, source: 'sim', status: 'live' });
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
        if (!isDemo()) {
          const rs = await computeRoutes({ ...routeOpts(), origin: ev.from, destination: d.location, via: get().via.map((v) => v.location), alternatives: false });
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
    const kmh = fix.speed != null && fix.speed >= 0 ? fix.speed * 3.6 : get().liveSpeedKmh * 0.6;
    set({ position: fix.pos, accuracy: fix.accuracy ?? null, fixQuality: quality(fix.accuracy), liveSpeedKmh: kmh < 1.5 ? 0 : kmh });
    if (get().mode === 'navigating') engine.update(fix);
  };

  return {
    position: null, accuracy: null, fixQuality: 'none', liveSpeedKmh: 0, gpsError: null, destination: null, via: [], routes: [], selected: 0,
    loading: false, error: null, mode: 'idle', simulating: false, simSpeed: 40,
    snapshot: EMPTY_SNAPSHOT, startedAt: 0, maxSpeed: 0, pendingTrip: null,
    ackTrip: () => set({ pendingTrip: null }),

    watchLocation() {
      if (!('geolocation' in navigator)) { set({ gpsError: 'Geolocation is not available in this browser.' }); return () => {}; }
      if (geoWatch != null) return () => {};
      // 1) instant approximate fix from Wi-Fi / mobile network (fast, works indoors)
      if (!get().position) get().locateNow();
      // 2) continuous precise fixes (GPS + Wi-Fi fused by the phone)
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
      const from = origin(get());
      try {
        const routes = !isDemo()
          ? await computeRoutes({ ...routeOpts(), origin: from, destination: to.location, via: via.map((v) => v.location) })
          : syntheticRoutes(from, to.location);
        set({ routes, loading: false });
      } catch (e: any) {
        set({ loading: false, error: e instanceof NoBikeRouteError ? e.message : (e.message ?? 'Could not calculate a route') });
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
      if (useTelemetry.getState().source === 'sim') useTelemetry.getState().reset();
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

    locateNow() {
      return new Promise<void>((resolve) => {
        if (!('geolocation' in navigator)) return resolve();
        navigator.geolocation.getCurrentPosition(
          (p) => {
            if (!get().simulating && !nativeWatcherActive()) {
              const acc = p.coords.accuracy;
              // never replace a precise fix with a worse quick one
              if (!(get().fixQuality === 'precise' && quality(acc) === 'coarse')) set({ position: { lat: p.coords.latitude, lng: p.coords.longitude }, accuracy: acc, fixQuality: quality(acc), gpsError: null });
            }
            resolve();
          },
          () => resolve(),
          { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: 6000 },
        );
      });
    },

    async addFuelStop() {
      const s = get();
      const at = s.position ?? origin(s);
      const list = await nearby('fuel', at);
      if (!list.length) return 'No fuel stations found nearby.';
      const best = list.sort((a, b) => haversine(at, a.location) - haversine(at, b.location))[0];
      if (s.mode === 'navigating') {
        const d = s.destination!;
        set({ via: [best, ...s.via] });
        const rs = !isDemo() ? await computeRoutes({ ...routeOpts(), origin: at, destination: d.location, via: [best, ...s.via].map((v) => v.location), alternatives: false }) : syntheticRoutes(at, best.location);
        set({ routes: [rs[0]], selected: 0 });
        engine.replaceRoute(rs[0]);
        sim?.setRoute(rs[0], null);
        speak(`Adding fuel stop, ${best.name}`);
      } else if (s.destination) await get().addVia(best);
      else await get().plan(best);
      return `Fuel stop: ${best.name}`;
    },

    shareText() {
      const s = get(); const snap = s.snapshot; const p = s.position;
      const here = p ? `https://maps.google.com/?q=${p.lat.toFixed(6)},${p.lng.toFixed(6)}` : '';
      if (s.mode === 'navigating' && s.destination) {
        return `I'm riding to ${s.destination.name}. ETA ${formatClock(new Date(snap.etaMs))} (${formatDuration(snap.remainingDurationS)} left). I'm here: ${here}`;
      }
      if (s.destination && s.routes[s.selected]) {
        const r = s.routes[s.selected];
        return `Heading to ${s.destination.name}, about ${formatDuration(r.trafficDurationS ?? r.durationS)} by motorcycle. I'm here: ${here}`;
      }
      return `My location: ${here}`;
    },
  };
});
