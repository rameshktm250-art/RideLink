import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNav } from '../state/nav';
import { useSettings } from '../state/settings';
import { useCollection } from '../state/data';
import { useBle } from '../lib/ble/store';
import { MapView } from '../components/MapView';
import { SearchBox } from '../components/SearchBox';
import { TftDashboard } from '../components/TftDashboard';
import { ManeuverIcon } from '../components/ManeuverIcon';
import { formatClock, formatDistance, formatDuration, uid } from '../lib/format';
import { reverseGeocode, nearby, googleMapsNavUrl, type NearbyKind } from '../lib/maps/places';
import { setVoiceEnabled } from '../lib/nav/voice';
import { hasMapsKey } from '../lib/maps/loader';
import type { Place } from '../lib/nav/types';
import type { SavedPlace } from '../lib/data/types';

export default function Navigate() {
  const nav = useNav();
  const st = useSettings();
  const places = useCollection<SavedPlace>('places');
  const ble = useBle();
  const [pins, setPins] = useState<Place[]>([]);
  const [pinLabel, setPinLabel] = useState('');
  const [recenter, setRecenter] = useState(0);
  const [addingStop, setAddingStop] = useState(false);
  const navigating = nav.mode === 'navigating';
  const snap = nav.snapshot;
  const locked = navigating && st.safetyLock && snap.speedKmh > 15;

  useEffect(() => nav.watchLocation(), []); // eslint-disable-line
  useEffect(() => { setVoiceEnabled(st.voice); }, [st.voice]);

  const home = places.items.find((p) => p.kind === 'home');
  const work = places.items.find((p) => p.kind === 'work');

  const remember = useCallback((p: Place) => {
    const recents = places.items.filter((x) => x.kind === 'recent').sort((a, b) => b.ts - a.ts);
    recents.slice(9).forEach((r) => places.remove(r.id));
    places.upsert({ ...p, id: `recent-${p.id}`, kind: 'recent', ts: Date.now() });
  }, [places]);

  const choose = useCallback(async (p: Place) => {
    setPins([]);
    remember(p);
    await nav.plan(p);
  }, [nav, remember]);

  const onMapClick = useCallback(async (ll: { lat: number; lng: number }) => {
    if (navigating || nav.mode === 'preview') return;
    await choose(await reverseGeocode(ll));
  }, [navigating, nav.mode, choose]);

  const showNearby = async (k: NearbyKind, label: string) => {
    try { setPins(await nearby(k, nav.position ?? { lat: 6.0329, lng: 80.2168 })); setPinLabel(label); } catch { setPins([]); }
  };

  const endTrip = () => nav.stop(true);
  const route = nav.routes[nav.selected];
  const isFav = nav.destination && places.items.some((p) => p.kind === 'favourite' && p.location.lat === nav.destination!.location.lat && p.location.lng === nav.destination!.location.lng);
  const toggleFav = () => {
    const d = nav.destination; if (!d) return;
    const ex = places.items.find((p) => p.kind === 'favourite' && p.location.lat === d.location.lat && p.location.lng === d.location.lng);
    if (ex) places.remove(ex.id); else places.upsert({ ...d, id: uid(), kind: 'favourite', ts: Date.now() });
  };

  const btText = useMemo(() => ({ idle: 'Bluetooth: not connected', choosing: 'Bluetooth: choosing…', connecting: 'Bluetooth: connecting…', connected: `Bluetooth: ${ble.deviceName}`, reconnecting: 'Bluetooth: reconnecting…', error: 'Bluetooth: error' }[ble.state]), [ble.state, ble.deviceName]);

  return (
    <div className="fixed inset-0 bottom-[68px]">
      <MapView
        routes={nav.routes} selected={nav.selected} onSelectRoute={nav.select}
        position={nav.position} heading={snap.headingDeg} destination={nav.destination} via={nav.via}
        pins={pins} following={navigating} onMapClick={onMapClick} onPinClick={choose} recenterSignal={recenter}
      />

      {/* ───────── top area ───────── */}
      <div className="safe-t pointer-events-none absolute inset-x-0 top-0 z-10 p-3">
        {navigating ? (
          <div className="card pointer-events-auto fade-in mx-auto flex max-w-xl items-center gap-4 !bg-black/90 p-4 text-white">
            <ManeuverIcon m={snap.status === 'rerouting' ? 'STRAIGHT' : snap.nextManeuver} size={72} className={snap.status === 'rerouting' ? 'text-zinc-600' : 'text-orange-500'} />
            <div className="min-w-0">
              <div className="display text-5xl leading-none">{snap.status === 'rerouting' ? 'Rerouting…' : formatDistance(snap.distanceToTurnM, st.units)}</div>
              <div className="truncate text-sm text-zinc-300">{snap.status === 'rerouting' ? 'Finding a new route' : snap.nextInstruction}</div>
            </div>
          </div>
        ) : (
          <div className="pointer-events-auto mx-auto max-w-xl space-y-2">
            <div className="card p-2"><SearchBox bias={nav.position} onPick={choose} /></div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              <button className="chip" disabled={!home} onClick={() => home && choose(home)}>🏠 Home</button>
              <button className="chip" disabled={!work} onClick={() => work && choose(work)}>💼 Work</button>
              <button className="chip" onClick={() => showNearby('fuel', 'Fuel')}>⛽ Fuel</button>
              <button className="chip" onClick={() => showNearby('workshop', 'Workshops')}>🔧 Workshops</button>
              <button className="chip" onClick={() => showNearby('hospital', 'Hospitals')}>🏥 Hospitals</button>
              <button className="chip" onClick={nav.planDemoLoop}>🧪 Test loop</button>
            </div>
            {pins.length > 0 && <div className="chip !bg-black/80 text-white">{pinLabel}: {pins.length} nearby — tap a marker to route <button className="ml-2 underline" onClick={() => setPins([])}>clear</button></div>}
            {nav.gpsError && <div className="card p-2 text-xs text-amber-400">{nav.gpsError}</div>}
          </div>
        )}
      </div>

      {/* recenter */}
      {!navigating && <button aria-label="Recenter" className="btn absolute right-3 top-[40%] z-10 !min-h-12 !w-12 !p-0" onClick={() => setRecenter((n) => n + 1)}>◎</button>}

      {/* ───────── bottom sheet ───────── */}
      <div className="safe-b absolute inset-x-0 bottom-0 z-10 p-3">
        <div className="mx-auto max-w-xl space-y-2">
          {navigating && (
            <>
              {(st.widgets.tft || nav.simulating) && <div className="fade-in"><TftDashboard units={st.units} compact /></div>}
              <div className="card fade-in p-4">
                <div className="grid grid-cols-4 gap-2 text-center">
                  {st.widgets.eta && <Stat l="ETA" v={formatClock(new Date(snap.etaMs || Date.now()))} />}
                  {st.widgets.remaining && <Stat l="Left" v={formatDistance(snap.remainingDistanceM, st.units)} />}
                  {st.widgets.remaining && <Stat l="Time" v={formatDuration(snap.remainingDurationS)} />}
                  {st.widgets.speed && <Stat l="km/h" v={String(Math.round(snap.speedKmh))} />}
                </div>
                <div className="mt-3 flex gap-2">
                  <button className="btn flex-1" disabled={locked} onClick={() => st.set('voice', !st.voice)} aria-pressed={st.voice}>{st.voice ? '🔊 Voice on' : '🔇 Muted'}</button>
                  <button className="btn btn-danger flex-1" onClick={endTrip}>End</button>
                </div>
                {locked && <div className="mt-2 text-center text-xs text-amber-400">Eyes on the road — other controls are locked while moving.</div>}
                {nav.simulating && (
                  <div className="mt-3 space-y-2 border-t border-line pt-3">
                    <div className="label">Simulator</div>
                    <div className="flex items-center gap-3 text-sm">
                      <span className="w-16">{nav.simSpeed} km/h</span>
                      <input type="range" min={10} max={90} step={5} value={nav.simSpeed} onChange={(e) => nav.setSimSpeed(+e.target.value)} className="flex-1 accent-orange-500" aria-label="Simulated speed" />
                      <button className="btn !min-h-10" onClick={nav.nudge}>Off-route</button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {!navigating && nav.mode === 'preview' && (
            <div className="card fade-in max-h-[62vh] space-y-3 overflow-auto p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="label">Destination</div>
                  <div className="truncate text-lg font-bold">{nav.destination?.name}</div>
                  <div className="truncate text-xs text-muted">{nav.destination?.address}</div>
                </div>
                <div className="flex gap-2">
                  <button className="btn !min-h-10 !px-3" onClick={toggleFav} aria-label="Favourite">{isFav ? '★' : '☆'}</button>
                  <button className="btn !min-h-10 !px-3" onClick={nav.clear} aria-label="Close">✕</button>
                </div>
              </div>

              {nav.loading && <div className="py-3 text-center text-sm text-muted">Calculating routes…</div>}
              {nav.error && <div className="rounded-xl bg-red-950/60 p-3 text-sm text-red-300">{nav.error}</div>}

              {nav.routes.map((r, i) => (
                <button key={r.id} onClick={() => nav.select(i)} className={`w-full rounded-2xl border p-3 text-left ${i === nav.selected ? 'border-accent bg-accent/10' : 'border-line'}`}>
                  <div className="flex items-baseline justify-between">
                    <div className="display text-2xl">{formatDuration(r.trafficDurationS ?? r.durationS)}<span className="ml-2 text-sm normal-case text-muted">{formatClock(new Date(Date.now() + (r.trafficDurationS ?? r.durationS) * 1000))}</span></div>
                    <div className="font-semibold">{formatDistance(r.distanceM, st.units)}</div>
                  </div>
                  <div className="truncate text-xs text-muted">{r.summary}{r.travelMode === 'DRIVE' && hasMapsKey ? ' · car routing' : ''}{r.travelMode === 'TWO_WHEELER' ? ' · two-wheeler routing' : ''}{r.trafficDurationS ? ' · live traffic' : ''}</div>
                  {r.warnings.length > 0 && <div className="mt-1 text-xs text-amber-400">{r.warnings[0]}</div>}
                </button>
              ))}

              {nav.via.length > 0 && (
                <div className="space-y-1">
                  <div className="label">Stops</div>
                  {nav.via.map((v, i) => <div key={i} className="flex items-center justify-between rounded-xl bg-panel2 px-3 py-2 text-sm"><span className="truncate">{i + 1}. {v.name}</span><button onClick={() => nav.removeVia(i)} className="text-muted">remove</button></div>)}
                </div>
              )}
              {addingStop ? (
                <SearchBox bias={nav.position} placeholder="Add a stop" onPick={(p) => { setAddingStop(false); nav.addVia(p); }} />
              ) : (
                <button className="btn w-full !min-h-11" onClick={() => setAddingStop(true)}>＋ Add a stop</button>
              )}

              <details className="rounded-xl bg-panel2 p-3 text-sm">
                <summary className="cursor-pointer font-semibold">Route options</summary>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {([['preferTwoWheeler', 'Two-wheeler routing'], ['avoidHighways', 'Avoid highways'], ['avoidTolls', 'Avoid tolls'], ['avoidFerries', 'Avoid ferries']] as const).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={st[k]} onChange={(e) => { st.set(k, e.target.checked); setTimeout(() => nav.destination && nav.plan(nav.destination, nav.via), 0); }} />{label}</label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted">Google offers two-wheeler routing only in some countries; elsewhere the app falls back to standard road routing.</p>
              </details>

              <div className="flex gap-2">
                <button className="btn btn-primary flex-[2]" disabled={!route} onClick={() => nav.start()}>Start navigation</button>
                <button className="btn flex-1" disabled={!route} onClick={() => nav.start({ simulate: true })}>Simulate</button>
              </div>
              {nav.destination && nav.destination.id !== 'demo-loop' && (
                <a className="btn w-full !min-h-11 text-sm" target="_blank" rel="noreferrer"
                  href={googleMapsNavUrl(nav.destination.location, nav.via.map((v) => v.location), st.preferTwoWheeler)}>
                  Open in Google Maps app (works with dashboard-mirroring apps)
                </a>
              )}
              <div className="text-center text-xs text-muted">{btText}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const Stat = ({ l, v }: { l: string; v: string }) => (
  <div className="min-w-0"><div className="label">{l}</div><div className="display whitespace-nowrap text-xl">{v}</div></div>
);
