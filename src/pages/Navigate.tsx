import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNav } from '../state/nav';
import { useSettings } from '../state/settings';
import { useCollection } from '../state/data';
import { useBle } from '../lib/ble/store';
import { ktmGen3 } from '../lib/ble/dashLink';
import { MapView } from '../components/MapView';
import { TftDashboard } from '../components/TftDashboard';
import { ManeuverIcon } from '../components/ManeuverIcon';
import { Icon, type IconName } from '../components/Icon';
import { Sheet, Expand, type Snap } from '../components/Sheet';
import { SearchOverlay } from '../components/nav/SearchOverlay';
import { RouteCard } from '../components/nav/RouteCard';
import { SosModal } from '../components/nav/SosModal';
import { BikePhoto, Plate } from '../components/BikeBits';
import { formatClock, formatDistance, formatDuration, uid } from '../lib/format';
import { reverseGeocode, nearby, googleMapsNavUrl, walkToUrl, type NearbyKind } from '../lib/maps/places';
import { routeBadges } from '../lib/maps/bikeRules';
import { setVoiceEnabled } from '../lib/nav/voice';
import { engine } from '../lib/maps/engine';
import { RideCluster, EngineStats } from '../components/RideCluster';
import { createPortal } from 'react-dom';
import { haversine } from '../lib/geo';
import type { Place } from '../lib/nav/types';
import type { Bike, SavedPlace } from '../lib/data/types';
import { modelById } from '../lib/data/models';

interface Contact { id: string; name: string; phone: string }

const QUICK: { k: NearbyKind; label: string; icon: IconName; tint: string }[] = [
  { k: 'fuel', label: 'Fuel', icon: 'fuel', tint: 'bg-amber-500/15 text-amber-400' },
  { k: 'workshop', label: 'Workshop', icon: 'wrench', tint: 'bg-sky-500/15 text-sky-400' },
  { k: 'food', label: 'Food', icon: 'food', tint: 'bg-pink-500/15 text-pink-400' },
  { k: 'hospital', label: 'Hospital', icon: 'hospital', tint: 'bg-red-500/15 text-red-400' },
  { k: 'police', label: 'Police', icon: 'police', tint: 'bg-indigo-500/15 text-indigo-300' },
  { k: 'atm', label: 'ATM', icon: 'pin', tint: 'bg-emerald-500/15 text-emerald-400' },
];

export default function Navigate() {
  const nav = useNav();
  const st = useSettings();
  const places = useCollection<SavedPlace>('places');
  const bikes = useCollection<Bike>('bikes');
  const contacts = useCollection<Contact>('contacts');
  const ble = useBle();

  const [snap, setSnap] = useState<Snap>('half');
  const [searchOpen, setSearchOpen] = useState(false);
  const [stopSearch, setStopSearch] = useState(false);
  const [openRoute, setOpenRoute] = useState<number | null>(null);
  const [pins, setPins] = useState<Place[]>([]);
  const [pinLabel, setPinLabel] = useState('');
  const [dropped, setDropped] = useState<Place | null>(null);
  const [recenter, setRecenter] = useState(0);
  const [sos, setSos] = useState(false);
  const [toast, setToast] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [gauges, setGauges] = useState(false);
  const eng = engine();
  const [, tick] = useState(0);

  const navigating = nav.mode === 'navigating';
  const preview = nav.mode === 'preview';
  const s = nav.snapshot;
  const locked = navigating && st.safetyLock && s.speedKmh > 15;
  const route = nav.routes[nav.selected];
  const badges = useMemo(() => routeBadges(nav.routes), [nav.routes]);

  useEffect(() => nav.watchLocation(), []); // eslint-disable-line
  useEffect(() => { setVoiceEnabled(st.voice); }, [st.voice]);
  useEffect(() => { setSnap(navigating ? 'peek' : 'half'); setOpenRoute(null); }, [nav.mode]); // eslint-disable-line
  useEffect(() => { ktmGen3.onState = () => tick((n) => n + 1); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t); }, [toast]);

  const bike = bikes.items.find((b) => b.id === st.activeBikeId) ?? bikes.items[0];
  const home = places.items.find((p) => p.kind === 'home');
  const work = places.items.find((p) => p.kind === 'work');
  const parking = places.items.find((p) => p.kind === 'parking');
  const recents = places.items.filter((p) => p.kind === 'recent').sort((a, b) => b.ts - a.ts).slice(0, 5);

  const remember = useCallback((p: Place) => {
    const old = places.items.filter((x) => x.kind === 'recent').sort((a, b) => b.ts - a.ts);
    old.slice(11).forEach((r) => places.remove(r.id));
    places.upsert({ id: `recent-${p.id}`, name: p.name, address: p.address, location: p.location, kind: 'recent', ts: Date.now() });
  }, [places]);

  const choose = useCallback(async (p: Place) => {
    setPins([]); setDropped(null);
    remember(p);
    await nav.plan(p);
  }, [nav, remember]);

  const onMapClick = useCallback(async (ll: { lat: number; lng: number }) => {
    if (navigating || preview) return;
    setDropped({ id: 'pin', name: 'Dropped pin', address: `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`, location: ll });
    setDropped(await reverseGeocode(ll));
  }, [navigating, preview]);

  const showNearby = async (k: NearbyKind, label: string) => {
    try {
      const at = nav.position ?? { lat: 6.9271, lng: 79.8612 };
      const list = (await nearby(k, at)).sort((a, b) => haversine(at, a.location) - haversine(at, b.location));
      setPins(list); setPinLabel(label); setSnap('half');
      if (!list.length) setToast(`No ${label.toLowerCase()} found nearby`);
    } catch (e: any) { setToast(e.message); setPins([]); }
  };

  const parkHere = () => {
    if (!nav.position) { setToast('Waiting for your location…'); return; }
    places.items.filter((p) => p.kind === 'parking').forEach((p) => places.remove(p.id));
    places.upsert({ id: `parking-${uid()}`, name: 'My parked bike', address: new Date().toLocaleString(), location: nav.position, kind: 'parking', ts: Date.now() });
    setToast('Parking spot saved');
  };

  const share = async () => {
    const text = nav.shareText();
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard?.writeText(text); setToast('Copied to clipboard'); } } catch { /* cancelled */ }
  };

  const isFav = !!nav.destination && places.items.some((p) => p.kind === 'favourite' && p.location.lat === nav.destination!.location.lat && p.location.lng === nav.destination!.location.lng);
  const toggleFav = () => {
    const d = nav.destination; if (!d) return;
    const ex = places.items.find((p) => p.kind === 'favourite' && p.location.lat === d.location.lat && p.location.lng === d.location.lng);
    if (ex) places.remove(ex.id); else { places.upsert({ id: uid(), name: d.name, address: d.address, location: d.location, kind: 'favourite', ts: Date.now() }); setToast('Saved to favourites'); }
  };

  const replan = (k: 'avoidTolls' | 'avoidFerries' | 'avoidHighways' | 'trafficAware' | 'preferTwoWheeler', v: boolean) => {
    st.set(k, v);
    setTimeout(() => nav.destination && nav.plan(nav.destination, nav.via), 0);
  };

  const accTxt = nav.fixQuality === 'none' ? 'Finding your location…' : `${nav.fixQuality === 'precise' ? 'GPS' : 'Wi-Fi / mobile'} · ±${Math.round(nav.accuracy ?? 0)} m`;
  const dashLinked = ktmGen3.state === 'ready';
  const overSpeed = st.speedAlertKmh > 0 && s.speedKmh > st.speedAlertKmh;
  const then = route?.steps[s.stepIndex + 2];
  const sheetPeek = navigating ? 112 : preview ? 168 : 124;

  // ───────────────────── sheet headers ─────────────────────
  const idleHeader = (
    <div className="flex items-center gap-3 px-4 pb-3">
      <Link to="/garage" className="press relative shrink-0" aria-label="Open garage">
        <BikePhoto id={bike?.coverId ?? bike?.photoIds?.[0]} className="h-16 w-16" />
        <span className={`absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-panel ${ble.state === 'connected' ? 'bg-green-500' : 'bg-zinc-500'}`} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="display truncate text-2xl leading-none">{bike ? bike.nickname : 'Add your bike'}</div>
        <div className="mt-1 flex items-center gap-2">
          {bike?.plate ? <Plate value={bike.plate} className="!text-sm !py-0" /> : <span className="truncate text-xs text-muted">{bike ? modelById(bike.modelId).label : 'Photos, number plate & service log'}</span>}
        </div>
      </div>
      <Link to="/connect" className={`chip press shrink-0 !py-2 ${dashLinked ? '!bg-green-950 text-green-300' : ble.state === 'connected' ? '!bg-sky-950 text-sky-300' : ''}`}>
        <Icon name="bluetooth" size={16} />{dashLinked ? 'Dash' : ble.state === 'connected' ? 'Bike' : 'Pair'}
      </Link>
    </div>
  );

  const previewHeader = route || nav.loading || nav.error ? (
    <div className="px-4 pb-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-bold leading-tight">{nav.destination?.name}</div>
          {route ? (
            <div className="mt-0.5 text-sm"><span className="display text-xl text-accent">{formatDuration(route.trafficDurationS ?? route.durationS)}</span><span className="text-muted"> · {formatDistance(route.distanceM, st.units)} · {formatClock(new Date(Date.now() + (route.trafficDurationS ?? route.durationS) * 1000))}</span></div>
          ) : nav.loading ? <div className="shimmer mt-2 h-5 w-40 rounded" /> : <div className="text-sm text-red-400">No route</div>}
        </div>
        <button className="fab press !h-11 !w-11" onClick={toggleFav} aria-label={isFav ? 'Remove favourite' : 'Save favourite'}><Icon name="star" className={isFav ? 'fill-accent text-accent' : ''} /></button>
        <button className="fab press !h-11 !w-11" onClick={nav.clear} aria-label="Close"><Icon name="close" /></button>
      </div>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-primary press flex-[2] !min-h-13 text-lg" disabled={!route} onClick={() => nav.start()}><Icon name="play" size={20} /> Start</button>
        <button className="btn press flex-1" disabled={!route} onClick={() => nav.start({ simulate: true })}>Test ride</button>
        <button className="btn press !px-3" onClick={share} aria-label="Share"><Icon name="share" /></button>
      </div>
    </div>
  ) : null;

  const navHeader = (
    <div className="flex items-center gap-3 px-4 pb-3">
      <div className="min-w-0 flex-1">
        <div className="display text-3xl leading-none text-green-400">{formatClock(new Date(s.etaMs || Date.now()))}</div>
        <div className="mt-1 text-sm text-muted">{formatDuration(s.remainingDurationS)} · {formatDistance(s.remainingDistanceM, st.units)}</div>
      </div>
      <button className="fab press" disabled={locked} onClick={() => st.set('voice', !st.voice)} aria-label={st.voice ? 'Mute voice' : 'Unmute voice'}><Icon name={st.voice ? 'volume' : 'mute'} /></button>
      <button className="btn btn-danger press !min-h-12 !px-5" onClick={() => nav.stop(true)}>End</button>
    </div>
  );

  return (
    <div className="fixed inset-x-0 top-0" style={{ bottom: navigating ? 0 : 'calc(68px + env(safe-area-inset-bottom))' }}>
      <MapView
        routes={nav.routes} selected={nav.selected} onSelectRoute={(i) => { nav.select(i); setOpenRoute(null); }}
        position={nav.position} accuracy={nav.accuracy} heading={s.headingDeg} destination={nav.destination ?? dropped} via={nav.via}
        pins={pins} following={navigating} onMapClick={onMapClick} onPinClick={choose} recenterSignal={recenter}
        traffic={st.trafficLayer} mapType={st.mapType} bottomInset={snap === 'peek' ? sheetPeek : window.innerHeight * 0.5}
      />

      {/* ───────── top: search / turn banner ───────── */}
      <div className="safe-t pointer-events-none absolute inset-x-0 top-0 z-10 px-3 pt-3">
        <div className="mx-auto max-w-xl space-y-2">
          {navigating ? (
            <>
              <div className="slide-down pointer-events-auto flex items-center gap-4 rounded-3xl bg-[#0f5132] p-4 text-white shadow-2xl" style={{ background: s.status === 'rerouting' ? '#3f3f46' : undefined }}>
                <ManeuverIcon m={s.status === 'rerouting' ? 'STRAIGHT' : s.nextManeuver} size={64} className="shrink-0 text-white" />
                <div className="min-w-0">
                  <div className="display text-5xl leading-none">{s.status === 'rerouting' ? 'Rerouting…' : formatDistance(s.distanceToTurnM, st.units)}</div>
                  <div className="mt-1 line-clamp-2 text-base font-semibold leading-tight text-white/90">{s.status === 'rerouting' ? 'Finding a motorcycle route' : s.nextInstruction}</div>
                </div>
              </div>
              {then && s.status !== 'rerouting' && (
                <div className="pop pointer-events-auto inline-flex items-center gap-2 rounded-2xl bg-[#0a3a24] px-3 py-1.5 text-sm font-semibold text-white shadow-lg">Then <ManeuverIcon m={then.maneuver} size={22} className="text-white" /></div>
              )}
              {dashLinked && <div className="pop pointer-events-auto ml-2 inline-flex items-center gap-1.5 rounded-2xl bg-black/70 px-3 py-1.5 text-xs font-bold text-green-300"><Icon name="bluetooth" size={14} /> On dashboard</div>}
            </>
          ) : (
            <>
              <button className="press pointer-events-auto flex w-full items-center gap-3 rounded-full border border-line bg-panel/95 px-4 py-3 text-left shadow-xl backdrop-blur" onClick={() => setSearchOpen(true)}>
                <Icon name="search" className="text-accent" />
                <span className="flex-1 truncate text-base text-muted">{preview ? nav.destination?.name : 'Where to?'}</span>
                <span className="badge bg-accent/15 text-accent"><Icon name="bike" size={12} /> Bike</span>
              </button>
              <div className="pointer-events-auto flex items-center gap-2">
                <span className={`chip !py-1 text-xs backdrop-blur ${nav.fixQuality === 'precise' ? '!bg-green-950/90 text-green-300' : nav.fixQuality === 'coarse' ? '!bg-amber-950/90 text-amber-300' : '!bg-panel/90 text-muted'}`}>
                  <span className={`h-2 w-2 rounded-full ${nav.fixQuality === 'precise' ? 'bg-green-400' : nav.fixQuality === 'coarse' ? 'bg-amber-400 animate-pulse' : 'bg-zinc-500 animate-pulse'}`} />{accTxt}
                </span>
                {pins.length > 0 && <button className="chip pop !py-1 text-xs !bg-black/80 text-white" onClick={() => setPins([])}>{pinLabel}: {pins.length} · clear ✕</button>}
              </div>
              {nav.gpsError && <div className="card pointer-events-auto p-2 text-xs text-amber-400">{nav.gpsError}</div>}
            </>
          )}
        </div>
      </div>

      {/* ───────── floating buttons ───────── */}
      <div className="absolute right-3 z-10 flex flex-col gap-2" style={{ top: navigating ? 'calc(env(safe-area-inset-top) + 180px)' : 'calc(env(safe-area-inset-top) + 120px)' }}>
        <button className="fab press" onClick={() => { nav.locateNow(); setRecenter((n) => n + 1); }} aria-label="My location"><Icon name="locate" /></button>
        {eng === 'google' && <button className={`fab press ${st.trafficLayer ? 'on' : ''}`} onClick={() => st.set('trafficLayer', !st.trafficLayer)} aria-label="Traffic layer" aria-pressed={st.trafficLayer}><Icon name="traffic" /></button>}
        {eng === 'google' && !navigating && <button className={`fab press ${st.mapType === 'hybrid' ? 'on' : ''}`} onClick={() => st.set('mapType', st.mapType === 'hybrid' ? 'roadmap' : 'hybrid')} aria-label="Satellite view"><Icon name="layers" /></button>}
        {eng === 'osm' && <button className="fab press" onClick={() => st.set('theme', st.theme === 'dark' ? 'light' : 'dark')} aria-label="Day / night map"><Icon name="layers" /></button>}
        <button className="fab press" onClick={() => setGauges(true)} aria-label="Gauges"><Icon name="gauge" /></button>
        <button className="fab press !bg-red-600 !text-white" onClick={() => setSos(true)} aria-label="Emergency"><Icon name="sos" /></button>
      </div>

      {/* rotor cluster: speed (orange above your alert) + RPM + gear */}
      {navigating && (
        <button className="pop absolute left-2 z-10 rounded-full" style={{ bottom: sheetPeek + 8 }} onClick={() => setGauges(true)} aria-label="Open gauges">
          <RideCluster speedKmh={s.speedKmh} size={150} compact />
        </button>
      )}

      {/* dropped pin card */}
      {dropped && !preview && !navigating && (
        <div className="rise absolute inset-x-3 z-20 mx-auto max-w-xl" style={{ bottom: (snap === 'peek' ? sheetPeek : window.innerHeight * 0.5) + 10 }}>
          <div className="card flex items-center gap-3 p-3 shadow-2xl">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent"><Icon name="pin" /></span>
            <div className="min-w-0 flex-1"><div className="truncate font-bold">{dropped.name}</div><div className="truncate text-xs text-muted">{dropped.address}</div></div>
            <button className="btn btn-primary press !min-h-11" onClick={() => choose(dropped)}>Go</button>
            <button className="fab press !h-11 !w-11" onClick={() => setDropped(null)} aria-label="Dismiss"><Icon name="close" /></button>
          </div>
        </div>
      )}

      {toast && <div className="pop absolute inset-x-0 top-1/3 z-30 mx-auto w-fit rounded-full bg-black/85 px-4 py-2 text-sm font-semibold text-white">{toast}</div>}

      {/* ───────── bottom sheet ───────── */}
      <Sheet snap={snap} onSnap={setSnap} peek={sheetPeek} header={navigating ? navHeader : preview ? previewHeader : idleHeader} safeBottom={navigating}>
        {/* IDLE */}
        {!navigating && !preview && (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2">
              <QuickTile icon="home" label="Home" tint="bg-accent/15 text-accent" disabled={!home} onClick={() => home && choose(home)} i={0} />
              <QuickTile icon="work" label="Work" tint="bg-accent/15 text-accent" disabled={!work} onClick={() => work && choose(work)} i={1} />
              {parking
                ? <QuickTile icon="parking" label="My bike" tint="bg-violet-500/15 text-violet-300" onClick={() => window.open(walkToUrl(parking.location), '_blank')} i={2} />
                : <QuickTile icon="parking" label="Park here" tint="bg-violet-500/15 text-violet-300" onClick={parkHere} i={2} />}
              <QuickTile icon="route" label="Test loop" tint="bg-zinc-500/20 text-zinc-300" onClick={nav.planDemoLoop} i={3} />
              {QUICK.map((q, i) => <QuickTile key={q.k} icon={q.icon} label={q.label} tint={q.tint} onClick={() => showNearby(q.k, q.label)} i={i + 4} />)}
              <QuickTile icon="share" label="Share me" tint="bg-teal-500/15 text-teal-300" onClick={share} i={10} />
              <QuickTile icon="sos" label="SOS" tint="bg-red-500/20 text-red-400" onClick={() => setSos(true)} i={11} />
            </div>

            {pins.length > 0 && (
              <section className="rise space-y-1">
                <div className="label px-1">{pinLabel} nearby</div>
                {pins.slice(0, 8).map((p) => <PlaceRow key={p.id} p={p} from={nav.position} onClick={() => choose(p)} icon="pin" units={st.units} />)}
              </section>
            )}

            {parking && (
              <section className="rise flex items-center gap-3 rounded-2xl bg-violet-500/10 p-3">
                <Icon name="parking" className="text-violet-300" />
                <div className="min-w-0 flex-1 text-sm"><div className="font-bold">Bike parked</div><div className="truncate text-xs text-muted">{parking.address}{nav.position ? ` · ${formatDistance(haversine(nav.position, parking.location))} away` : ''}</div></div>
                <button className="btn press !min-h-10 !px-3 text-sm" onClick={() => places.remove(parking.id)}>Clear</button>
              </section>
            )}

            {recents.length > 0 && (
              <section className="space-y-1">
                <div className="label px-1">Recent</div>
                {recents.map((p) => <PlaceRow key={p.id} p={p} from={nav.position} onClick={() => choose(p)} icon="clock" units={st.units} />)}
              </section>
            )}

            {eng === 'demo' && (
              <Link to="/settings" className="block rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300">
                <b>Offline demo.</b> Switch the map engine to OpenStreetMap in Settings for real maps and routes (free, no key).
              </Link>
            )}
            {eng === 'osm' && <p className="px-1 text-center text-[11px] text-muted">Map data © OpenStreetMap contributors · OpenFreeMap · Valhalla. No live traffic.</p>}
          </div>
        )}

        {/* PREVIEW */}
        {preview && (
          <div className="space-y-3">
            {nav.loading && [0, 1].map((k) => <div key={k} className="shimmer h-28 rounded-3xl" />)}
            {nav.error && <div className="rise rounded-2xl bg-red-950/60 p-3 text-sm text-red-300">{nav.error}</div>}
            {nav.routes.map((r, i) => (
              <RouteCard key={r.id} r={r} i={i} selected={i === nav.selected} badges={badges[i] ?? []} open={openRoute === i} units={st.units}
                onSelect={() => { nav.select(i); setOpenRoute(null); }} onToggle={() => { setOpenRoute(openRoute === i ? null : i); setSnap('full'); }} />
            ))}

            {/* stops */}
            <section className="space-y-2">
              {nav.via.map((v, i) => (
                <div key={i} className="rise flex items-center gap-3 rounded-2xl bg-panel2 px-3 py-2 text-sm">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-sky-500/20 text-xs font-bold text-sky-300">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{v.name}</span>
                  <button onClick={() => nav.removeVia(i)} className="text-muted" aria-label={`Remove stop ${v.name}`}><Icon name="close" size={18} /></button>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2">
                <button className="btn press !min-h-11 text-sm" onClick={() => setStopSearch(true)}><Icon name="plus" size={18} /> Add stop</button>
                <button className="btn press !min-h-11 text-sm" onClick={async () => setToast(await nav.addFuelStop())}><Icon name="fuel" size={18} /> Fuel stop</button>
              </div>
            </section>

            {/* options */}
            <section className="overflow-hidden rounded-2xl border border-line">
              <button className="flex w-full items-center justify-between px-4 py-3 font-semibold" onClick={() => setOptionsOpen(!optionsOpen)} aria-expanded={optionsOpen}>
                <span className="flex items-center gap-2"><Icon name="shield" size={18} className="text-sky-300" /> Route options</span>
                <Icon name={optionsOpen ? 'chevronUp' : 'chevronDown'} className="text-muted" />
              </button>
              <Expand open={optionsOpen}>
                <div className="space-y-1 px-4 pb-4">
                  {eng === 'google' ? <OptRow label="Motorcycle routing" hint="Google two-wheeler mode (supported in Sri Lanka)" on={st.preferTwoWheeler} set={(v) => replan('preferTwoWheeler', v)} />
                    : <OptRow label="Motorcycle routing" hint="OpenStreetMap motorcycle profile" on locked />}
                  <OptRow label="Avoid expressways" hint="Always on: motorcycles may not use E-roads" on locked />
                  <OptRow label="Avoid toll roads" on={st.avoidTolls} set={(v) => replan('avoidTolls', v)} />
                  <OptRow label="Avoid highways" on={st.avoidHighways} set={(v) => replan('avoidHighways', v)} />
                  <OptRow label="Avoid ferries" on={st.avoidFerries} set={(v) => replan('avoidFerries', v)} />
                  {eng === 'google' && <OptRow label="Live traffic" hint="Traffic-aware ETA and colours" on={st.trafficAware} set={(v) => replan('trafficAware', v)} />}
                </div>
              </Expand>
            </section>

            {nav.destination && nav.destination.id !== 'demo-loop' && (
              <a className="btn press w-full !min-h-11 text-sm" target="_blank" rel="noreferrer" href={googleMapsNavUrl(nav.destination.location, nav.via.map((v) => v.location), st.preferTwoWheeler)}>
                Open in Google Maps app
              </a>
            )}
          </div>
        )}

        {/* NAVIGATING */}
        {navigating && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2">
              <QuickTile icon="share" label="Share ETA" tint="bg-teal-500/15 text-teal-300" disabled={locked} onClick={share} i={0} />
              <QuickTile icon="fuel" label="Fuel stop" tint="bg-amber-500/15 text-amber-400" disabled={locked} onClick={async () => setToast(await nav.addFuelStop())} i={1} />
              <QuickTile icon="gauge" label="Gauges" tint="bg-orange-500/15 text-orange-400" onClick={() => setGauges(true)} i={2} />
              <QuickTile icon="sos" label="SOS" tint="bg-red-500/20 text-red-400" onClick={() => setSos(true)} i={3} />
            </div>
            {locked && <div className="text-center text-xs text-amber-400">Eyes on the road. Some controls are locked while moving.</div>}

            <EngineStats />
            {(st.widgets.tft || nav.simulating) && <TftDashboard units={st.units} compact />}

            {nav.simulating && (
              <div className="rounded-2xl bg-panel2 p-3">
                <div className="label">Test ride (simulated)</div>
                <div className="mt-2 flex items-center gap-3 text-sm">
                  <span className="w-16">{nav.simSpeed} km/h</span>
                  <input type="range" min={10} max={90} step={5} value={nav.simSpeed} onChange={(e) => nav.setSimSpeed(+e.target.value)} className="flex-1 accent-orange-500" aria-label="Simulated speed" />
                  <button className="btn !min-h-10" onClick={nav.nudge}>Off-route</button>
                </div>
              </div>
            )}

            {route && (
              <section>
                <div className="label px-1 pb-1">Upcoming turns</div>
                <ol className="space-y-1">
                  {route.steps.slice(s.stepIndex + 1, s.stepIndex + 9).map((st2, k) => (
                    <li key={k} className={`rise flex items-center gap-3 rounded-2xl px-2 py-2 ${k === 0 ? 'bg-accent/10' : ''}`} style={{ animationDelay: `${k * 40}ms` }}>
                      <ManeuverIcon m={st2.maneuver} size={30} className="shrink-0 text-accent" />
                      <div className="min-w-0 flex-1 text-sm leading-snug">{st2.instruction}</div>
                      <div className="shrink-0 text-xs text-muted">{formatDistance(Math.max(0, st2.startAlongM - s.traveledM), st.units)}</div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )}
      </Sheet>

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} onPick={choose} bias={nav.position} saved={places.items} />
      <SearchOverlay open={stopSearch} title="Add a stop" onClose={() => setStopSearch(false)} onPick={(p) => nav.addVia(p)} bias={nav.position} saved={places.items} />
      {gauges && createPortal(
        <div className="backdrop flex flex-col items-center justify-center gap-5 p-4" onClick={() => setGauges(false)} role="dialog" aria-label="Gauges">
          <div className="modal" onClick={(e) => e.stopPropagation()}><RideCluster speedKmh={s.speedKmh} size={Math.min(360, window.innerWidth - 32)} /></div>
          <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}><EngineStats /></div>
          {navigating && <div className="text-center"><div className="display text-3xl text-white">{formatDistance(s.distanceToTurnM, st.units)}</div><div className="text-sm text-white/70">{s.nextInstruction}</div></div>}
          <button className="btn press" onClick={() => setGauges(false)}>Close</button>
        </div>, document.body)}
      <SosModal open={sos} onClose={() => setSos(false)} position={nav.position} contacts={contacts.items} />
    </div>
  );
}

function QuickTile({ icon, label, tint, onClick, disabled, i }: { icon: IconName; label: string; tint: string; onClick: () => void; disabled?: boolean; i: number }) {
  return (
    <button className="tile press rise disabled:opacity-40" style={{ animationDelay: `${i * 35}ms` }} onClick={onClick} disabled={disabled}>
      <span className={`ic ${tint}`}><Icon name={icon} /></span>{label}
    </button>
  );
}

function PlaceRow({ p, from, onClick, icon, units }: { p: Place; from: { lat: number; lng: number } | null; onClick: () => void; icon: IconName; units: 'metric' | 'imperial' }) {
  return (
    <button className="press flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left active:bg-panel2" onClick={onClick}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-panel2 text-muted"><Icon name={icon} size={18} /></span>
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.name}</span><span className="block truncate text-xs text-muted">{p.address}</span></span>
      {from && <span className="shrink-0 text-xs text-muted">{formatDistance(haversine(from, p.location), units)}</span>}
      <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
    </button>
  );
}

function OptRow({ label, hint, on, set, locked }: { label: string; hint?: string; on: boolean; set?: (v: boolean) => void; locked?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div><div className="text-sm font-semibold">{label}</div>{hint && <div className="text-xs text-muted">{hint}</div>}</div>
      <button role="switch" aria-checked={on} aria-label={label} disabled={locked} onClick={() => set?.(!on)}
        className={`h-7 w-12 shrink-0 rounded-full p-1 transition-colors ${on ? 'bg-accent' : 'bg-panel2 border border-line'} ${locked ? 'opacity-60' : ''}`}>
        <span className={`block h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ${on ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
}
