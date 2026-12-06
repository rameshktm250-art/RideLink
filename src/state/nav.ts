import { create } from 'zustand';
import type { LatLng } from '../lib/geo';
import { bearing, destination as dest, haversine } from '../lib/geo';
import { NavEngine, type Fix } from '../lib/nav/engine';
import { RouteSimulator } from '../lib/nav/simulator';
import { demoLoop, routeFromWaypoints } from '../lib/nav/synthetic';
import { EMPTY_SNAPSHOT, type NavSnapshot, type Place, type Route } from '../lib/nav/types';
import { computeRoutes, NoBikeRouteError } from '../lib/maps/routes';
import { nearby, reverseGeocode } from '../lib/maps/places';
import { formatClock, formatDuration } from '../lib/format';
import { isDemo } from '../lib/maps/engine';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { speak } from '../lib/nav/voice';
import { isNative } from '../lib/native/platform';
import { startBackgroundFixes, stopBackgroundFixes } from '../lib/native/location';
import { useConnectivity, reportNet, startConnectivity, setRideTileCache } from '../lib/native/connectivity';
import { simulatedTft, companion, ktmGen3, useDashLink } from '../lib/ble/dashLink';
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
  /** when the last real location fix arrived (ms) */
  lastFixAt: number;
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
  /** recording a ride without navigation (timeline) */
  recording: boolean;
  startRecording(opts?: { auto?: boolean }): void;
  /** true when the current recording was started automatically */
  autoRec: boolean;
  /** (re)start or stop the low-power background watch used by auto-record */
  syncAutoRecord(): void;
  stopRecording(save?: boolean, endAt?: number): Promise<void>;
  /** turn a ride that was being recorded when the app was closed into a Timeline entry */
  recoverRide(): Promise<void>;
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
  function pushDash(force = false) {
    const now = Date.now();
    if (!force && now - lastDashSent < 800) return;
    lastDashSent = now;
    const p = engine.toDashPayload();
    simulatedTft.send(p);
    if (companion.available()) companion.send(p);
    if (ktmGen3.available()) ktmGen3.send(p);
  }

  // Keep the TFT fed like the other Gen-3 apps do (they resend on every ~1 s Maps update): guidance every second
  // even when standing still, and every slot rewritten every 10 s so a missed write can never leave a stale arrow.
  let beat = 0;
  setInterval(() => {
    if (get().mode !== 'navigating' || !ktmGen3.available()) return;
    if (++beat % 10 === 0) ktmGen3.refresh();
    pushDash(true);
  }, 1000);
  // the dash finished its handshake mid-ride (bike switched on later, or relinked after a drop): show the turn now
  useDashLink.subscribe((d, before) => {
    if (d.state === 'ready' && before.state !== 'ready' && get().mode === 'navigating') { ktmGen3.refresh(); pushDash(true); }
  });

  engine.subscribe(async (snap, ev) => {
    // back on the loaded route by following the arrow (e.g. while offline): nothing left to reroute
    if (pendingReroute && snap.status === 'navigating' && (snap.offRouteM ?? 0) < 40) { pendingReroute = false; offlineWarned = false; set({ error: null }); }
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
    if (ev?.type === 'reroute' && !rerouting) void reroute(ev.from);
  });

  /**
   * New route from where the rider is. Without internet we don't keep failing every 20 s: guidance keeps pointing
   * back to the loaded route (it is already on the phone), the map draws from saved tiles, and the reroute
   * runs by itself the moment a connection comes back.
   */
  let offlineWarned = false;
  let pendingReroute = false;
  async function reroute(from: { lat: number; lng: number }) {
    if (rerouting) return;
    const d = get().destination; if (!d) return;
    if (!isDemo() && !useConnectivity.getState().online) {
      pendingReroute = true;
      set({ error: 'Offline: follow the arrow back to your route. A new route is made as soon as you have signal.' });
      if (!offlineWarned) { offlineWarned = true; speak('No signal. Head back to the route.'); }
      return;
    }
    rerouting = true;
    speak('Rerouting');
    try {
      let r: Route;
      if (!isDemo()) {
        const t0 = Date.now();
        const rs = await computeRoutes({ ...routeOpts(), origin: from, destination: d.location, via: get().via.map((v) => v.location), alternatives: false });
        reportNet(true, Date.now() - t0);
        r = rs[0];
      } else r = syntheticRoutes(from, d.location)[0];
      set({ routes: [r], selected: 0, error: null });
      engine.replaceRoute(r);
      sim?.setRoute(r, null);
      sim?.returnToRoute();
      pendingReroute = false; offlineWarned = false;
    } catch (e: any) {
      reportNet(false, 0);
      pendingReroute = true;
      set({ error: `Couldn't reroute (${e.message}). Keep following the arrow; retrying when the connection is better.` });
      if (!offlineWarned) { offlineWarned = true; speak('Unable to reroute. Head back to the route.'); }
    } finally { rerouting = false; }
  }
  // connection back during a ride: finish the reroute that was waiting
  startConnectivity((online) => {
    if (!online || get().mode !== 'navigating') return;
    const snap = get().snapshot;
    if ((pendingReroute || snap.status === 'rerouting') && get().position) void reroute(get().position!);
  });

  async function acquireWake() {
    try { wakeLock = (await navigator.wakeLock?.request('screen')) ?? null; } catch { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && get().mode === 'navigating') acquireWake();
  });

  // ── ride track for the timeline ──
  let track: [number, number, number, number][] = [];
  let trackT0 = 0, movingS = 0, lastFixT = 0, fromName = '';
  const resetTrack = () => { track = []; trackT0 = Date.now(); movingS = 0; lastFixT = 0; fromName = ''; };
  const recordFix = (fix: Fix, kmh: number) => {
    const t = (fix.t - trackT0) / 1000;
    if (lastFixT && kmh > 3) movingS += Math.min(30, (fix.t - lastFixT) / 1000);
    lastFixT = fix.t;
    const last = track[track.length - 1];
    // keep a point every ≥15 m or ≥15 s, so an hour's ride is a few hundred points
    if (!last || haversine({ lat: last[0], lng: last[1] }, fix.pos) >= 15 || t - last[2] >= 15) {
      track.push([+fix.pos.lat.toFixed(6), +fix.pos.lng.toFixed(6), Math.round(t), Math.round(kmh)]);
      if (track.length > 3000) track = track.filter((_, i) => i % 2 === 0); // very long rides: halve resolution
    }
  };
  // ── auto-record: detect riding, detect parking, survive the app being closed ──
  const AUTO_START_KMH = 15, AUTO_START_S = 45, AUTO_STOP_KMH = 3, AUTO_STOP_S = 300;
  let fastSince = 0, slowSince = 0, lastPersist = 0;
  let preroll: { fix: Fix; kmh: number }[] = [];
  const REC_KEY = 'rl.recBuffer';
  const persist = (force = false) => {
    const s = get(); if (!s.recording) return;
    if (!force && Date.now() - lastPersist < 30000) return;
    lastPersist = Date.now();
    try { localStorage.setItem(REC_KEY, JSON.stringify({ startedAt: s.startedAt, track, maxSpeed: s.maxSpeed, movingS, fromName, auto: s.autoRec, rider: whoRides() })); } catch { /* storage full */ }
  };
  const clearPersist = () => { try { localStorage.removeItem(REC_KEY); } catch { /* ignore */ } };
  const autoTick = (fix: Fix, kmh: number) => {
    const s = get();
    if (!useSettings.getState().autoRecord || s.mode === 'navigating' || s.simulating) return;
    if (!s.recording) {
      preroll.push({ fix, kmh }); preroll = preroll.filter((p) => fix.t - p.fix.t < 180000).slice(-200);
      if (kmh > AUTO_START_KMH) { fastSince ||= fix.t; if (fix.t - fastSince >= AUTO_START_S * 1000) startAuto(); }
      else if (kmh < 10) fastSince = 0;
      return;
    }
    if (!s.autoRec) return;
    if (kmh < AUTO_STOP_KMH) {
      slowSince ||= fix.t;
      if (fix.t - slowSince >= AUTO_STOP_S * 1000) {
        // trim the parked tail so the ride ends where you stopped, not 5 minutes later
        const cut = (slowSince - trackT0) / 1000;
        track = track.filter((p) => p[2] <= cut + 5);
        get().stopRecording(true, slowSince);
      }
    } else slowSince = 0;
  };
  const startAuto = () => {
    const first = preroll.find((p) => p.kmh > 8) ?? preroll[0];
    get().startRecording({ auto: true });
    if (first) {
      // include the minute before detection, so the ride starts where you actually set off
      trackT0 = first.fix.t; set({ startedAt: first.fix.t });
      for (const p of preroll.filter((q) => q.fix.t >= first.fix.t)) recordFix(p.fix, p.kmh);
    }
    preroll = []; fastSince = 0; slowSince = 0;
  };

  const trackKm = () => { let d = 0; for (let i = 1; i < track.length; i++) d += haversine({ lat: track[i - 1][0], lng: track[i - 1][1] }, { lat: track[i][0], lng: track[i][1] }); return d / 1000; };
  const whoRides = () => { const st = useSettings.getState(); return { riderId: st.activeRiderId || undefined, bikeId: st.activeBikeId || undefined }; };
  const nameFor = (p: LatLng): Promise<string> => reverseGeocode(p).then((pl) => (pl.name === 'Dropped pin' ? '' : pl.name)).catch(() => '');

  let newestFixT = 0;
  const onFix = (fix: Fix) => {
    // two sources can deliver (phone GPS watch + native background watcher): keep only newer fixes
    if (!get().simulating) { if (fix.t && fix.t <= newestFixT) return; newestFixT = fix.t || Date.now(); }
    const kmh = fix.speed != null && fix.speed >= 0 ? fix.speed * 3.6 : get().liveSpeedKmh * 0.6;
    set({ position: fix.pos, accuracy: fix.accuracy ?? null, fixQuality: quality(fix.accuracy), liveSpeedKmh: kmh < 1.5 ? 0 : kmh, lastFixAt: Date.now() });
    autoTick(fix, kmh);
    if (get().mode === 'navigating' || get().recording) {
      recordFix(fix, kmh);
      if (get().recording) { set({ maxSpeed: Math.max(get().maxSpeed, kmh) }); persist(); }
      if (!fromName && track.length === 1) nameFor(fix.pos).then((n: string) => (fromName = n));
    }
    if (get().mode === 'navigating') engine.update(fix);
  };

  return {
    position: null, accuracy: null, fixQuality: 'none', liveSpeedKmh: 0, gpsError: null, lastFixAt: 0, destination: null, via: [], routes: [], selected: 0,
    loading: false, error: null, mode: 'idle', simulating: false, simSpeed: 40,
    snapshot: EMPTY_SNAPSHOT, startedAt: 0, maxSpeed: 0, pendingTrip: null, recording: false, autoRec: false,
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
          if (get().simulating) return; // the test-ride simulator owns the position then
          // always use the phone's own fixes too: the auto-record watcher only reports after 30 m of movement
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
      if (get().recording) get().stopRecording(true);
      resetTrack();
      set({ mode: 'navigating', simulating: simulate, startedAt: Date.now(), maxSpeed: 0 });
      useSettings.getState().voice; // voice state is read in speak()
      const d = get().destination;
      engine.start(route, Date.now(), true, d ? { location: d.location, name: d.name } : null);
      acquireWake();
      setRideTileCache(true);
      // dash: first arrow immediately, or connect/link now if it isn't yet
      if (ktmGen3.available()) { ktmGen3.refresh(); setTimeout(() => pushDash(true), 50); }
      else window.dispatchEvent(new Event('rl:need-dash'));
      // Native shell: switch to OS-level location updates so guidance continues with the screen locked.
      if (isNative && !simulate) void startBackgroundFixes(onFix, (m) => set({ gpsError: m }), { distanceFilter: 0 });
      get().watchLocation();
      if (simulate) {
        sim?.stop();
        sim = new RouteSimulator(route, onFix, { speedKmh: get().simSpeed, tickMs: 1000, timeScale: 8 });
        sim.start();
      }
    },

    stop(save = true) {
      setRideTileCache(false);
      sim?.stop(); sim = null;
      if (useTelemetry.getState().source === 'sim') useTelemetry.getState().reset();
      stopBackgroundFixes().then(() => get().syncAutoRecord());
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
      const dKm = Math.max((snap.traveledM || 0) / 1000, trackKm());
      if (dKm < 0.05) return;
      const simScale = s.simulating ? 8 : 1;
      const durationS = dur * simScale;
      const moving = Math.round(movingS) || Math.round(durationS); // fix timestamps already run at simulator speed
      set({ pendingTrip: {
        id: uid(), startedAt: s.startedAt, endedAt: Date.now(), destName: s.destination?.name ?? 'Trip',
        distanceKm: +dKm.toFixed(2), durationS: Math.round(durationS),
        avgSpeedKmh: moving > 0 ? +((dKm / moving) * 3600).toFixed(1) : 0,
        maxSpeedKmh: Math.round(s.maxSpeed), simulated: s.simulating,
        track: track.length > 1 ? track : undefined, fromName: fromName || undefined, destLocation: s.destination?.location,
        movingS: moving, kind: 'nav', ...whoRides(),
      } });
    },

    startRecording(opts = {}) {
      if (get().recording || get().mode === 'navigating') return;
      resetTrack();
      set({ recording: true, autoRec: !!opts.auto, startedAt: Date.now(), maxSpeed: 0 });
      get().watchLocation();
      if (isNative) void startBackgroundFixes(onFix, (m) => set({ gpsError: m }), { distanceFilter: 0, message: 'Recording your ride' });
      if (!opts.auto) { acquireWake(); speak('Ride recording started'); }
      persist(true);
    },

    async stopRecording(save = true, endAt?: number) {
      const s = get();
      if (!s.recording) return;
      set({ recording: false, autoRec: false });
      clearPersist();
      if (isNative && s.mode !== 'navigating' && !useSettings.getState().autoRecord) stopBackgroundFixes();
      if (get().mode !== 'navigating') { wakeLock?.release().catch(() => {}); wakeLock = null; }
      const dKm = trackKm();
      if (!save || dKm < 0.05 || track.length < 2) return;
      const last = track[track.length - 1];
      const endName = await nameFor({ lat: last[0], lng: last[1] });
      const ended = endAt ?? Date.now();
      const durationS = Math.round((ended - s.startedAt) / 1000);
      const moving = Math.round(movingS) || durationS;
      set({ pendingTrip: {
        id: uid(), startedAt: s.startedAt, endedAt: ended, destName: endName || 'Free ride',
        distanceKm: +dKm.toFixed(2), durationS, avgSpeedKmh: moving > 0 ? +((dKm / moving) * 3600).toFixed(1) : 0,
        maxSpeedKmh: Math.round(s.maxSpeed), track, fromName: fromName || undefined, destLocation: { lat: last[0], lng: last[1] },
        movingS: moving, kind: 'free', ...whoRides(),
      } });
    },

    async recoverRide() {
      if (get().recording) return;
      let b: any = null;
      try { b = JSON.parse(localStorage.getItem(REC_KEY) ?? 'null'); } catch { /* ignore */ }
      clearPersist();
      if (!b?.track || b.track.length < 2) return;
      const tr = b.track as [number, number, number, number][];
      let km = 0; for (let i = 1; i < tr.length; i++) km += haversine({ lat: tr[i - 1][0], lng: tr[i - 1][1] }, { lat: tr[i][0], lng: tr[i][1] }) / 1000;
      if (km < 0.2) return;
      const last = tr[tr.length - 1];
      const endName = await nameFor({ lat: last[0], lng: last[1] });
      const durationS = Math.max(1, last[2]);
      const moving = Math.round(b.movingS) || durationS;
      set({ pendingTrip: {
        id: uid(), startedAt: b.startedAt, endedAt: b.startedAt + durationS * 1000, destName: endName || 'Ride (recovered)',
        distanceKm: +km.toFixed(2), durationS, avgSpeedKmh: +((km / moving) * 3600).toFixed(1), maxSpeedKmh: Math.round(b.maxSpeed ?? 0),
        track: tr, fromName: b.fromName || undefined, destLocation: { lat: last[0], lng: last[1] }, movingS: moving, kind: 'free', ...(b.rider ?? {}),
      } });
    },

    syncAutoRecord() {
      if (!isNative) return;
      const on = useSettings.getState().autoRecord;
      if (on && get().mode !== 'navigating' && !get().recording) startBackgroundFixes(onFix, (m) => set({ gpsError: m }), { distanceFilter: 30, message: 'Auto-record is watching for rides' });
      if (!on && get().mode !== 'navigating' && !get().recording) stopBackgroundFixes();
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
            if (!get().simulating) {
              const acc = p.coords.accuracy;
              // never replace a precise fix with a worse quick one
              if (!(get().fixQuality === 'precise' && quality(acc) === 'coarse')) set({ position: { lat: p.coords.latitude, lng: p.coords.longitude }, accuracy: acc, fixQuality: quality(acc), gpsError: null, lastFixAt: Date.now() });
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
