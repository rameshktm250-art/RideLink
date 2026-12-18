import type { Route } from '../lib/nav/types';
import { hasMapsKey } from '../lib/maps/loader';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { Link, useLocation, useNavigate as useRouterNavigate } from 'react-router-dom';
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
import { useOfflineJob } from '../lib/maps/offlineJob';
import { AddShortcut } from '../components/nav/AddShortcut';
import { PreviewInfo } from '../components/nav/PreviewInfo';
import { useConnectivity } from '../lib/native/connectivity';
import { SearchOverlay } from '../components/nav/SearchOverlay';
import { RouteCard } from '../components/nav/RouteCard';
import { SosModal } from '../components/nav/SosModal';
import { BikePhoto, Plate } from '../components/BikeBits';
import { formatClock, formatDistance, formatDuration, uid } from '../lib/format';
import { reverseGeocode, nearby, googleMapsNavUrl, walkToUrl, type NearbyKind } from '../lib/maps/places';
import { routeBadges } from '../lib/maps/bikeRules';
import { setVoiceEnabled } from '../lib/nav/voice';
import { engine } from '../lib/maps/engine';
import { SpeedCard } from '../components/SpeedCard';
import { Draggable } from '../components/Draggable';
import { FavouriteDialog, favName } from '../components/nav/FavouriteDialog';
import { RiderCard, TurnBanner } from '../components/nav/FloatCards';
import { useActiveRider, Avatar } from '../components/Riders';
import { shareText, copyText } from '../lib/native/share';
import { haversine } from '../lib/geo';
import type { Place } from '../lib/nav/types';
import type { Bike, SavedPlace } from '../lib/data/types';
import { modelById } from '../lib/data/models';
import { useCompass, askCompass } from '../lib/native/compass';
import { useIsDark } from '../lib/theme';
import { AccountButton, AccountSheet, MapTypeSheet, PasteHelp } from '../components/nav/AccountSheet';
import { RideWeatherCard, RideWeatherChip } from '../components/nav/RideWeather';
import { StatusStrip } from '../components/nav/StatusStrip';
import { DotsFab, ToolsSheet, NorthFab, MusicBubble, SoundFab, MusicPicker, WazeBanner, MapSwitch, useCurrentStreet, FloatMenu, MusicMini, MusicGlyph, musicTap } from '../components/nav/MapChrome';
import { tabs as menuTabs } from '../components/BottomNav';
import { hasMapsKey as hasGoogleKey } from '../lib/maps/loader';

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
  const active = useActiveRider();

  const [snap, setSnap] = useState<Snap>('peek');
  const [searchOpen, setSearchOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteHelp, setPasteHelp] = useState(false);
  const [account, setAccount] = useState(false);
  const [mapTypeOpen, setMapTypeOpen] = useState(false);
  const [overview, setOverview] = useState(0);
  const [freeCam, setFreeCam] = useState(false);
  const [favFor, setFavFor] = useState<Place | null>(null);
  const [favEdit, setFavEdit] = useState<SavedPlace | undefined>(undefined);
  const [stopSearch, setStopSearch] = useState(false);
  const [openRoute, setOpenRoute] = useState<number | null>(null);
  const [pins, setPins] = useState<Place[]>([]);
  const [pinLabel, setPinLabel] = useState('');
  const [dropped, setDropped] = useState<Place | null>(null);
  const [recenter, setRecenter] = useState(0);
  const [sos, setSos] = useState(false);
  const [toast, setToast] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const eng = engine();
  const [, tick] = useState(0);

  const navigating = nav.mode === 'navigating';
  // "Fastest" on the quickest route, "+N min" on the others (like Google)
  const routeTime = (r: Route) => r.trafficDurationS ?? r.durationS;
  const fastestS = nav.routes.length > 1 ? Math.min(...nav.routes.map(routeTime)) : 0;
  const routeTag = (i: number): { text: string; tone: 'good' | 'warn' } | undefined => {
    if (nav.routes.length < 2) return undefined;
    const d = Math.round((routeTime(nav.routes[i]) - fastestS) / 60);
    return d <= 0 ? { text: 'Fastest', tone: 'good' } : { text: `+${d} min`, tone: 'warn' };
  };
  const preview = nav.mode === 'preview';
  const s = nav.snapshot;
  const compass = useCompass();
  // first GPS fix after opening the app: centre the map on you once
  const centredOnce = useRef(false);
  useEffect(() => {
    if (centredOnce.current || !nav.position || nav.mode !== 'idle') return;
    centredOnce.current = true; setRecenter((n) => n + 1);
  }, [nav.position, nav.mode]);
  useEffect(() => { void nav.locateNow(); }, []); // eslint-disable-line
  const isDark = useIsDark();
  // ME arrow: route/GPS direction while riding, live phone compass otherwise (turns as you turn)
  const heading = navigating ? (s.headingDeg ?? compass) : compass;
  const locked = navigating && st.safetyLock && s.speedKmh > 15;
  const route = nav.routes[nav.selected];
  const badges = useMemo(() => routeBadges(nav.routes), [nav.routes]);

  useEffect(() => { nav.watchLocation(); }, []); // eslint-disable-line -- keep watching on other tabs (auto-record)
  useEffect(() => { setVoiceEnabled(st.voice); }, [st.voice]);
  useEffect(() => { setSnap('peek'); setOpenRoute(null); }, [nav.mode]); // eslint-disable-line
  useEffect(() => { ktmGen3.onState = () => tick((n) => n + 1); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t); }, [toast]);

  const bike = active.bike ?? bikes.items.find((b) => b.id === st.activeBikeId) ?? bikes.items[0];
  const home = places.items.find((p) => p.kind === 'home');
  const work = places.items.find((p) => p.kind === 'work');
  const parking = places.items.find((p) => p.kind === 'parking');
  const favs = places.items.filter((p) => p.kind === 'favourite').sort((a, b) => a.ts - b.ts);
  const recents = places.items.filter((p) => p.kind === 'recent').sort((a, b) => b.ts - a.ts)
    .filter((p, i, all) => all.findIndex((q) => q.name === p.name && Math.abs(q.location.lat - p.location.lat) + Math.abs(q.location.lng - p.location.lng) < 0.0005) === i) // same place twice → once
    .slice(0, 5);

  const remember = useCallback((p: Place) => {
    const old = places.items.filter((x) => x.kind === 'recent').sort((a, b) => b.ts - a.ts);
    old.slice(11).forEach((r) => places.remove(r.id));
    places.upsert({ id: `recent-${p.id}`, name: p.name, address: p.address, location: p.location, kind: 'recent', ts: Date.now() });
  }, [places]);

  const choose = useCallback(async (p: Place) => {
    setPins([]); setDropped(null);
    remember(p);
    await nav.plan(p);
    // setting "Go straight to navigation": skip the preview and start riding on the fastest route
    if (useSettings.getState().directNav && useNav.getState().routes.length) { void askCompass(); useNav.getState().start(); }
  }, [nav, remember]); // eslint-disable-line

  const onMapClick = useCallback(async (ll: { lat: number; lng: number }) => {
    if (navigating || preview) return;
    setDropped({ id: 'pin', name: 'Dropped pin', address: `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`, location: ll });
    // keep the pin exactly where you tapped; the lookup only fills in the name/address
    const g = await reverseGeocode(ll);
    setDropped({ ...g, name: g.name || 'Dropped pin', location: ll });
  }, [navigating, preview]);

  const showNearby = async (k: NearbyKind, label: string) => {
    const at = nav.position;
    if (!at) { setToast('Waiting for your GPS location…'); nav.locateNow(); return; }
    setBusyKind(label); setPins([]); setDropped(null); setMe(false);
    try {
      const list = (await nearby(k, at)).sort((a, b) => haversine(at, a.location) - haversine(at, b.location)).slice(0, 25);
      setPins(list); setPinLabel(label); setSnap('half');
      if (!list.length) setToast(`No ${label.toLowerCase()} found within 40 km on the free map`);
    } catch (e: any) { setToast(e.message ?? 'Search failed'); }
    finally { setBusyKind(''); }
  };
  const [busyKind, setBusyKind] = useState('');
  const [setKind, setSetKind] = useState<'home' | 'work' | null>(null);
  const [me, setMe] = useState(false);
  const [meAddr, setMeAddr] = useState('');
  const showMe = async () => {
    void askCompass();
    setMe(true); setDropped(null); setRecenter((n) => n + 1);
    await nav.locateNow();
    const p = useNav.getState().position;
    if (p) setRecenter((n) => n + 1); // fly to the fix we just got (the first tap may have had none yet)
    else setToast('Finding you… make sure Location is on for Gen3 Connect');
    if (p) { setMeAddr('Finding address…'); reverseGeocode(p).then((pl) => setMeAddr(pl.address && pl.address !== `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` ? `${pl.name}, ${pl.address}` : pl.name)).catch(() => setMeAddr('')); }
  };
  const saveAs = (kind: 'home' | 'work', p: Place) => {
    places.items.filter((x) => x.kind === kind).forEach((x) => places.remove(x.id));
    places.upsert({ id: `${kind}-${uid()}`, name: p.name, address: p.address, location: p.location, kind, ts: Date.now() });
    setToast(`${kind === 'home' ? 'Home' : 'Work'} saved`);
  };
  const goHome = (kind: 'home' | 'work') => { const p = kind === 'home' ? home : work; if (p) choose(p); else setSetKind(kind); };
  const goParking = () => parking && nav.plan({ id: parking.id, name: 'My parked bike', address: parking.address, location: parking.location });

  const parkHere = () => {
    if (!nav.position) { setToast('Waiting for your location…'); return; }
    places.items.filter((p) => p.kind === 'parking').forEach((p) => places.remove(p.id));
    places.upsert({ id: `parking-${uid()}`, name: 'My parked bike', address: new Date().toLocaleString(), location: nav.position, kind: 'parking', ts: Date.now() });
    setToast('Parking spot saved');
  };

  const share = async (text = nav.shareText()) => {
    const r = await shareText(text);
    if (r === 'copied') setToast('Copied. Paste it in WhatsApp or SMS');
    if (r === 'failed') setToast('Could not share on this phone');
  };
  // Share button on the Lock Screen / Dynamic Island Live Activity
  useEffect(() => { const f = () => void share(); window.addEventListener('rl:share-trip', f); return () => window.removeEventListener('rl:share-trip', f); }); // eslint-disable-line

  const isFav = !!nav.destination && places.items.some((p) => p.kind === 'favourite' && p.location.lat === nav.destination!.location.lat && p.location.lng === nav.destination!.location.lng);
  const toggleFav = () => {
    const d = nav.destination; if (!d) return;
    const ex = places.items.find((p) => p.kind === 'favourite' && p.location.lat === d.location.lat && p.location.lng === d.location.lng);
    if (ex) { setFavEdit(ex); setFavFor(d); } else setFavFor(d);
  };

  const replan = (k: 'avoidTolls' | 'avoidFerries' | 'avoidHighways' | 'trafficAware' | 'preferTwoWheeler', v: boolean) => {
    st.set(k, v);
    setTimeout(() => nav.destination && nav.plan(nav.destination, nav.via), 0);
  };

  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const accTxt = nav.fixQuality === 'none' ? 'Finding your location…' : `${nav.fixQuality === 'precise' ? 'GPS' : 'Wi-Fi / mobile'} · ±${Math.round(nav.accuracy ?? 0)} m`;
  const dashLinked = ktmGen3.state === 'ready';
  const overSpeed = st.speedAlertKmh > 0 && s.speedKmh > st.speedAlertKmh;
  const then = route?.steps[s.stepIndex + 2];
  const next = route?.steps[s.stepIndex + 1];
  const thenGap = then && next ? Math.max(0, then.startAlongM - next.startAlongM) : undefined;
  // the floating route pieces measure themselves so the (invisible) sheet is exactly as tall as they are
  const pvRef = useRef<HTMLDivElement>(null);
  const [pvH, setPvH] = useState(0);
  useEffect(() => {
    const el = pvRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setPvH(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el); return () => ro.disconnect();
  });
  const sheetPeek = navigating ? 92 : preview ? (route ? (pvH ? pvH + 14 : 300) : 84) : more ? 180 : 124;
  // a new route opens the sheet like the mockup: route source, routes and Start all visible
  useEffect(() => { if (preview && nav.routes.length) setSnap('peek'); }, [preview, nav.routes.length]); // eslint-disable-line
  const btState: 'off' | 'bike' | 'dash' = dashLinked ? 'dash' : ble.state === 'connected' ? 'bike' : 'off';
  // speed card only while riding (mockup home has none)
  const street = useCurrentStreet(nav.position);
  const sheetTop = snap === 'peek' ? sheetPeek : snap === 'half' ? Math.round(window.innerHeight * 0.5) : window.innerHeight;
  const [menuOpen, setMenuOpen] = useState<'tools' | 'menu' | null>(null);
  const go = useRouterNavigate();
  useEffect(() => { setMenuOpen(null); }, [nav.mode, snap]);
  useEffect(() => { if (nav.mode !== 'idle') setMore(false); }, [nav.mode]);
  // the map stays alive behind other tabs: close its pop-ups when you leave it, so they never show over another page
  const where = useLocation().pathname;
  useEffect(() => { if (where !== '/') { setAccount(false); setMenuOpen(null); setAdding(false); setSearchOpen(false); setMapTypeOpen(false); setSos(false); } }, [where]); // eslint-disable-line
  const NAV_TOP = 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 164px)';
  const [showWx, setShowWx] = useState(false);
  const job = useOfflineJob();
  const dlRing = job.running ? (job.prog ? job.prog.done / Math.max(1, job.prog.total) : 0) : job.msg ? (job.ok ? 1 : -1) : null;
  const dlLabel = job.running ? `Offline maps · ${Math.floor((dlRing ?? 0) * 100)}%` : job.msg ? (job.ok ? 'Offline maps · ready ✓' : 'Offline maps · stopped, tap to restart') : 'Offline maps';
  const offReady = useConnectivity((c) => c.packs.some((pk) => pk.complete)) && st.useOffline !== false;
  const openOffline = () => { if (!job.running) job.clearMsg(); go('/offline'); };
  const switchMap = () => {
    if (eng === 'google') { st.set('engine', 'osm'); setToast('Free map (OpenStreetMap)'); return; }
    if (!hasGoogleKey) { setToast('Google maps need your Google key: Settings → Maps'); return; }
    st.set('engine', 'google'); setToast('Google maps');
  };
  const showSpeed = !preview && !me && pins.length === 0 && !dropped && (navigating || nav.liveSpeedKmh > 3);

  // ───────────────────── sheet headers ─────────────────────
  const chipIc = (icon: IconName, bg: string, fg: string) => <span className="ic" style={{ background: bg, color: fg }}><Icon name={icon} size={14} /></span>;
  const [tapped, setTapped] = useState('');
  const tap = (k: string, f: () => void) => { setTapped(k); window.setTimeout(() => setTapped((t) => (t === k ? '' : t)), 1100); f(); };
  const qi = (k: string, label: string, icon: IconName, f: () => void, busy = false) => (
    <button key={k} className={`qi press ${tapped === k ? 'glow-on' : ''} ${busy ? 'busy' : ''}`} onClick={() => tap(k, f)} aria-label={label}><Icon name={icon} size={19} /></button>
  );
  const idleHeader = (
    <div className="px-4 pb-1" onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button')) e.stopPropagation(); }}>
      <div className="home-bar fl">
        <button className="home-search press" onClick={() => setSearchOpen(true)}><Icon name="search" size={19} className="shrink-0 text-muted" /><span className="shrink-0">Where to?</span>{street && <span className="near" aria-label={`You are on ${street}`}><Icon name="pin" size={12} className="shrink-0 text-accent" /><span>{street}</span></span>}</button>
      </div>
      <div className="qrow">
        {qi('home', home ? 'Ride home' : 'Set home', 'home', () => goHome('home'))}
        {qi('work', work ? 'Ride to work' : 'Set work', 'work', () => goHome('work'))}
        {qi('fuel', 'Fuel nearby', 'fuel', () => showNearby('fuel', 'Fuel'), busyKind === 'Fuel')}
        {qi('wrench', 'Service / workshop nearby', 'wrench', () => showNearby('workshop', 'Workshop'), busyKind === 'Workshop')}
        <button className="home-avatar qav press" onClick={() => setAccount(true)} aria-label="Account"><Avatar r={active.rider} size={40} /></button>
      </div>
    </div>
  );

  // mockup: the destination is in the search bar; the sheet shows route source, routes and a big Start
  // route sheet header: always shows the essentials, so the sheet is never blank when slid down
  const rt = route ? (route.trafficDurationS ?? route.durationS) : 0;
  const floatPv = !!route && snap === 'peek';
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const previewHeader = route || nav.loading || nav.error ? (floatPv ? (
    // route chosen, sheet down: every piece floats on its own over the map (no card behind them)
    <div ref={pvRef} className="pvf px-1 pb-1">
      <div className="pvf-in" style={{ animationDelay: '0ms' }} onPointerDown={stop}><PreviewInfo route={route} /></div>
      <div className="pvf-in mt-2 flex items-center gap-2" style={{ animationDelay: '60ms' }}>
        <div className="gp pvf-time min-w-0 flex-1">
          <b>{formatDuration(rt)}</b>
          <span className="truncate">{formatDistance(route!.distanceM, st.units)} · {formatClock(new Date(Date.now() + rt * 1000))}</span>
        </div>
        <button className="gp pvf-ic press" onPointerDown={stop} onClick={toggleFav} aria-label={isFav ? 'Remove favourite' : 'Save favourite'}><Icon name="star" size={19} className={isFav ? 'fill-accent text-accent' : ''} /></button>
        <button className="gp pvf-ic press" onPointerDown={stop} onClick={() => share()} aria-label="Share"><Icon name="share" size={19} /></button>
        <button className="gp pvf-ic press" onPointerDown={stop} onClick={nav.clear} aria-label="Close"><Icon name="close" size={19} /></button>
      </div>
      <div className="pvf-in mt-2 flex gap-2" style={{ animationDelay: '120ms' }} onPointerDown={stop}>
        {nav.routes.length > 1 && <button className="routesbtn gp press" onClick={(e) => { e.stopPropagation(); setSnap('half'); }}>Routes</button>}
        <button className="gobtn press" onClick={(e) => { e.stopPropagation(); void askCompass(); nav.start(); }}><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z" /></svg> Go</button>
      </div>
    </div>
  ) : (
    <div className="px-4 pb-2">
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          {route ? (
            <>
              <div className="rcard-time !text-[22px] leading-none">{formatDuration(rt)}</div>
              <div className="mt-1 truncate text-[12.5px] text-muted">{formatDistance(route.distanceM, st.units)} · Arrive {formatClock(new Date(Date.now() + rt * 1000))}</div>
            </>
          ) : <div className="py-2 text-[14px] text-muted">{nav.loading ? 'Finding routes…' : 'No route found'}</div>}
        </div>
        <button className="press grid h-9 w-9 place-items-center rounded-full text-muted" onPointerDown={stop} onClick={toggleFav} aria-label={isFav ? 'Remove favourite' : 'Save favourite'}><Icon name="star" size={19} className={isFav ? 'fill-accent text-accent' : ''} /></button>
        <button className="press grid h-9 w-9 place-items-center rounded-full text-muted" onPointerDown={stop} onClick={() => share()} aria-label="Share"><Icon name="share" size={19} /></button>
        <button className="press grid h-9 w-9 place-items-center rounded-full text-muted" onPointerDown={stop} onClick={nav.clear} aria-label="Close"><Icon name="close" size={19} /></button>
      </div>
    </div>
  )) : null;

  // End = one tap: the ride is saved and you are straight back on the normal map (not the route preview,
  // where Go sits under your thumb and a second tap would start the ride again)
  const endRide = () => {
    if (useNav.getState().mode !== 'navigating') return;
    nav.stop(true);
    useNav.setState({ destination: null, via: [], routes: [], error: null, mode: 'idle' });
    setSnap('peek');
  };

  // mockup: arrival time, time + distance left, End. (Voice on/off lives in Settings.)
  const navHeader = (
    <div className="flex items-center gap-3 px-5 pb-3">
      <div className="min-w-0 flex-1">
        <div className="nav-eta">{formatClock(new Date(s.etaMs || Date.now()))}</div>
        <div className="whitespace-nowrap text-[13px] text-muted">{formatDuration(s.remainingDurationS)} · {formatDistance(s.remainingDistanceM, st.units)}</div>
      </div>
      <button className="nav-end press" onPointerDown={(e) => e.stopPropagation()} onClick={endRide}>End</button>
    </div>
  );

  return (
    <div className="fixed inset-x-0 top-0" style={{ bottom: 0 }} onPointerDownCapture={() => { void askCompass(); }}>
      <MapView
        routes={nav.routes} selected={nav.selected} onSelectRoute={(i) => { nav.select(i); setOpenRoute(null); }}
        position={nav.position} accuracy={nav.accuracy} heading={heading} destination={nav.destination ?? dropped} droppedPin={!nav.destination && !!dropped} via={nav.via}
        pins={pins} following={navigating} onMapClick={onMapClick} onPinClick={choose} recenterSignal={recenter}
        onFreeCamera={setFreeCam} speedKmh={nav.liveSpeedKmh} overviewSignal={overview} progressM={navigating ? Math.max(0, (nav.routes[Math.max(0, nav.selected)]?.distanceM ?? 0) - s.remainingDistanceM) : 0} traffic={st.trafficLayer} mapType={st.mapType} bottomInset={(snap === 'peek' ? sheetPeek : window.innerHeight * 0.5) + (navigating ? 0 : 80)}
      />

      {/* ───────── top: search / turn banner ───────── */}
      <div className="safe-t pointer-events-none absolute inset-x-0 top-0 z-10 px-3 pt-3">
        <div className="mx-auto max-w-xl space-y-2">
          {navigating ? (
            <>
              <WazeBanner maneuver={s.nextManeuver} distanceM={s.distanceToTurnM} instruction={s.nextInstruction} road={s.nextRoad} rerouting={s.status === 'rerouting'}
                then={then?.maneuver} thenGapM={thenGap} units={st.units} onDash={dashLinked} />
              <div style={{ height: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 98px)' }} />
              {nav.error && <div className="pop pointer-events-auto rounded-2xl bg-black/85 px-3 py-2 text-xs text-amber-200" role="status">{nav.error}</div>}
            </>
          ) : (
            <>
              {preview && <button className="fromto2 pointer-events-auto" onClick={() => setSearchOpen(true)} aria-label="Change destination">
                <span className="gp ft-pill ft-from"><i />Your location</span>
                <span className="gp ft-pill ft-to"><i /><span className="min-w-0"><b className="block truncate">{nav.destination?.name}</b>
                  {nav.destination?.address && nav.destination.address !== nav.destination.name && <small className="block truncate">{nav.destination.address}</small>}</span></span>
              </button>}
              {/* mockup: just the search bar and your avatar. Paste lives in search; profile, bike and signal in the avatar menu. */}
              <div className="flex items-start gap-2">

              </div>
              {nav.gpsError && <div className="card pointer-events-auto p-2 text-xs text-amber-400">{nav.gpsError}</div>}
            </>
          )}
        </div>
      </div>

      {/* ───────── floating buttons ───────── */}
      {/* home map (mockup): SOS top-left · tools top-right · orange menu above the sheet. Each has its own spot. */}
      {!navigating && !preview && (
        <>
          <button className="sos-fab press absolute left-4 z-20" style={{ top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 12px)' }} onClick={() => setSos(true)} aria-label="Emergency SOS"><Icon name="sos" size={20} /></button>
          <button className="mfab press absolute right-4 z-20" style={{ top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 12px)' }} onClick={showMe} aria-label="Show my location"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="text-accent"><path d="M12 2l7 19-7-4-7 4z" /></svg></button>
          <DotsFab style={{ right: 16, top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 70px)' }} onClick={() => setMenuOpen('tools')} ring={dlRing} ready={offReady} />
          <ToolsSheet open={menuOpen === 'tools' && !navigating} onClose={() => setMenuOpen(null)} title="Map" accent="tools" tiles={[
            { key: 'type', label: 'Map layers', sub: eng === 'google' ? (st.mapType === 'hybrid' ? 'Satellite' : 'Streets') : 'Streets / satellite', icon: <Icon name="layers" size={19} />, onClick: () => (eng === 'google' ? st.set('mapType', st.mapType === 'hybrid' ? 'roadmap' : 'hybrid') : setMapTypeOpen(true)) },
            { key: 'eng', label: eng === 'google' ? 'Google map' : 'Free map', sub: eng === 'google' ? 'tap for Free map' : 'tap for Google', on: true, icon: <Icon name="map" size={19} />, onClick: switchMap },
            { key: 'traffic', label: 'Traffic', sub: eng === 'google' ? (st.trafficLayer ? 'On' : 'Off') : 'Google map only', on: eng === 'google' && st.trafficLayer, icon: <Icon name="traffic" size={19} />, onClick: () => (eng === 'google' ? st.set('trafficLayer', !st.trafficLayer) : setToast('Traffic needs the Google map')) },
            { key: 'off', label: 'Offline maps', sub: dlLabel.replace('Offline maps · ', '').replace('Offline maps', offReady ? 'Ready ✓' : 'Download'), on: dlRing != null || offReady, icon: <Icon name="download" size={19} />, onClick: openOffline },
          ]} />
          <div className="absolute right-4 z-20" style={{ top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 128px)' }}><MusicBubble /></div>
          <MusicMini style={{ top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 128px)', right: 72 }} />
        </>
      )}
      {navigating && <MusicMini style={{ bottom: `calc(${(snap === 'peek' ? sheetPeek : window.innerHeight * 0.5) + 26}px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom)))` }} />}
      {preview ? (
        <div className="absolute right-3 z-10 flex flex-col gap-2" style={{ top: preview ? 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 130px)' : 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 62px)' }}>
          <button className={`fab press me-fab ${me ? 'on' : ''}`} onClick={showMe} aria-label="Me: show my current location"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z" /></svg></button>
          {eng === 'google' && <button className={`fab press ${st.trafficLayer ? 'on' : ''}`} onClick={() => st.set('trafficLayer', !st.trafficLayer)} aria-label="Traffic layer" aria-pressed={st.trafficLayer}><Icon name="traffic" /></button>}
          {eng === 'google' && <button className={`fab press ${st.mapType === 'hybrid' ? 'on' : ''}`} onClick={() => st.set('mapType', st.mapType === 'hybrid' ? 'roadmap' : 'hybrid')} aria-label="Satellite view"><Icon name="layers" /></button>}
          {eng === 'osm' && <button className="fab press" onClick={() => setMapTypeOpen(true)} aria-label="Map type"><Icon name="layers" /></button>}
          <button className="fab press !bg-red-600 !text-white" onClick={() => setSos(true)} aria-label="Emergency"><Icon name="sos" /></button>
        </div>
      ) : navigating ? (
        <>
          <Draggable storageKey="rl.northPos" resetEvent="rl:speed-reset" defaultStyle={{ left: 16, top: NAV_TOP }}>
            <NorthFab rotateDeg={heading ?? 0} onClick={() => setRecenter((n) => n + 1)} />
          </Draggable>
          {showWx && <Draggable storageKey="rl.weatherPos" resetEvent="rl:speed-reset" defaultStyle={{ left: 16, top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 320px)' }}>
            <RideWeatherChip route={nav.routes[Math.max(0, nav.selected)]} />
          </Draggable>}
          <div className="absolute right-4 z-20" style={{ top: NAV_TOP }}><MusicBubble /></div>
          <DotsFab label="Ride tools" style={{ right: 16, top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 222px)' }} onClick={() => setMenuOpen('tools')} ring={dlRing} />
          <ToolsSheet open={menuOpen === 'tools' && navigating} onClose={() => setMenuOpen(null)} title="Ride" accent="tools" tiles={[
            { key: 'share', label: 'Share trip', sub: 'Live link', icon: <Icon name="share" size={19} />, onClick: () => void share() },
            { key: 'voice', label: 'Voice', sub: st.voice ? 'On · tap to mute' : 'Muted', on: st.voice, icon: <Icon name={st.voice ? 'volume' : 'mute'} size={19} />, onClick: () => st.set('voice', !st.voice) },
            { key: 'wx', label: 'Weather', sub: showWx ? 'Showing' : 'On your route', on: showWx, icon: <Icon name="cloud" size={19} />, onClick: () => setShowWx((w) => !w) },
            { key: 'eng', label: eng === 'google' ? 'Google map' : 'Free map', sub: eng === 'google' ? 'tap for Free map' : 'tap for Google', icon: <Icon name="map" size={19} />, onClick: switchMap },
            ...(eng === 'google' ? [{ key: 'traffic', label: 'Traffic', sub: st.trafficLayer ? 'On' : 'Off', on: st.trafficLayer, icon: <Icon name="traffic" size={19} />, onClick: () => st.set('trafficLayer', !st.trafficLayer) }] : []),
            ...(dlRing != null ? [{ key: 'off', label: 'Offline maps', sub: dlLabel.replace('Offline maps · ', ''), on: true, icon: <Icon name="download" size={19} />, onClick: openOffline }] : []),
          ]} />
        </>
      ) : null}

      {/* re-center: only shows after you move/zoom the map yourself; sits just above the speed card's home spot */}
      {navigating && freeCam && (
        <button className="recenter-pill pill-in press absolute left-3 z-20 !bg-panel !text-fg" style={{ bottom: `calc(${(snap === 'peek' ? sheetPeek : window.innerHeight * 0.5) + 30}px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom)))` }}
          onClick={() => setOverview((n) => n + 1)} aria-label="Show the whole route"><svg className="ov-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>Overview</button>
      )}
      {navigating && freeCam && (
        <button className="recenter-pill pill-in press absolute right-3 z-20" style={{ bottom: `calc(${(snap === 'peek' ? sheetPeek : window.innerHeight * 0.5) + 30}px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom)))` }}
          onClick={() => setRecenter((n) => n + 1)} aria-label="Re-center on my bike">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="rc-ic text-accent"><path d="M12 2l7 19-7-4-7 4z" /></svg>
          Re-center
        </button>
      )}

      {/* compact speed card: orange above your speed alert; tap to cascade open RPM / gear / stats */}
      {showSpeed && !navigating && snap !== 'full' && (
        <div className="absolute left-0 z-20" style={{ bottom: `calc(${sheetTop}px + 10px + var(--dock-space))` }}>
          <SpeedCard speedKmh={nav.liveSpeedKmh} plate={bike?.plate} simple />
        </div>
      )}
      {showSpeed && navigating && (
        <Draggable key="nav" storageKey={navigating ? 'rl.speedPosNav' : 'rl.speedPos'} resetEvent="rl:speed-reset"
          defaultStyle={navigating ? { left: 0, top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 236px)' } : { right: 12, bottom: `calc(${(snap === 'peek' ? sheetPeek : window.innerHeight * 0.5) + 10}px + var(--dock-space))` }}>
          <SpeedCard speedKmh={navigating ? s.speedKmh : nav.liveSpeedKmh} maxKmh={navigating ? nav.maxSpeed : undefined} plate={bike?.plate} simple />
        </Draggable>
      )}

      {/* dropped pin card (mockup 7): sits above the sheet AND the dock, never behind them */}
      {dropped && !preview && !navigating && (
        <div className="pin-card rise absolute inset-x-3 z-30 mx-auto max-w-xl" style={{ bottom: `calc(${sheetPeek + 12}px + var(--dock-space))` }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><div className="text-[16px] font-bold">{dropped.name}</div><div className="truncate text-xs text-muted">{dropped.address}{nav.position ? ` · ${formatDistance(haversine(nav.position, dropped.location), st.units)}` : ''}</div></div>
            <button className="press grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted" onClick={() => setDropped(null)} aria-label="Dismiss">✕</button>
          </div>
          <div className="mt-3 flex gap-2">
            <button className="press flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent py-2.5 font-bold text-black" onClick={() => choose(dropped)}><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z" /></svg>Directions</button>
            <button className="press rounded-xl bg-panel2 px-4 py-2.5 font-semibold" onClick={() => setFavFor(dropped)}>☆ Save</button>
            <button className="press rounded-xl bg-panel2 px-4 py-2.5" onClick={() => void share(`${dropped.name}\nhttps://maps.google.com/?q=${dropped.location.lat},${dropped.location.lng}`)} aria-label="Share">↗</button>
          </div>
        </div>
      )}

      {me && !navigating && !preview && nav.position && (
        <div className="rise absolute inset-x-3 z-30 mx-auto max-w-xl" style={{ bottom: `calc(${(snap === 'peek' ? sheetPeek : window.innerHeight * 0.5) + 12}px + var(--dock-space))` }}>
          <div className="mecard ktm-cut p-3">
            <div className="flex items-center gap-3">
              <span className="me-badge">ME</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{meAddr || 'Your current location'}</div>
                <div className="font-mono text-[11px] opacity-70">{nav.position.lat.toFixed(6)}, {nav.position.lng.toFixed(6)} · ±{Math.round(nav.accuracy ?? 0)} m {nav.fixQuality === 'precise' ? 'GPS' : 'Wi-Fi/mobile'}</div>
              </div>
              <button className="fab press !h-9 !w-9" onClick={() => setMe(false)} aria-label="Close"><Icon name="close" size={16} /></button>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              <button className="cardbtn text-[11px]" onClick={() => share(`I'm here: https://maps.google.com/?q=${nav.position!.lat.toFixed(6)},${nav.position!.lng.toFixed(6)}`)}>Share</button>
              <button className="cardbtn text-[11px]" onClick={async () => setToast((await copyText(`${nav.position!.lat.toFixed(6)}, ${nav.position!.lng.toFixed(6)}`)) ? 'Coordinates copied' : 'Could not copy')}>Copy</button>
              <button className="cardbtn text-[11px]" onClick={() => { const p = nav.position!; setFavEdit(undefined); setFavFor({ id: 'me', name: meAddr && meAddr !== 'Finding address…' ? meAddr.split(',')[0] : 'Saved spot', address: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`, location: p }); }}>Save</button>
              <button className="cardbtn text-[11px]" onClick={parkHere}>Park</button>
            </div>
          </div>
        </div>
      )}
      {pins.length > 0 && !navigating && !preview && snap !== 'full' && (
        <button className="pins-chip pop press absolute left-3.5 z-20" style={{ bottom: `calc(${sheetTop}px + 10px + var(--dock-space))` }} onClick={() => setPins([])} aria-label={`Clear ${pinLabel} pins`}>
          <Icon name={pinLabel === 'Fuel' ? 'fuel' : pinLabel === 'Workshop' ? 'wrench' : 'pin'} size={15} className="text-accent" /><span>{pinLabel}s · {pins.length}</span><span className="x">✕</span>
        </button>
      )}
      {busyKind && <div className="pop absolute inset-x-0 top-1/3 z-30 mx-auto flex w-fit items-center gap-2 rounded-full bg-black/85 px-4 py-2 text-sm font-semibold text-white"><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-accent" />Finding {busyKind.toLowerCase()} near you…</div>}

      {toast && <div className="pop absolute inset-x-0 top-1/3 z-30 mx-auto w-fit rounded-full bg-black/85 px-4 py-2 text-sm font-semibold text-white">{toast}</div>}

      {/* ───────── bottom sheet ───────── */}
      <Sheet className={preview && route && snap === 'peek' ? 'floatcard ghost' : navigating || preview ? 'floatcard' : snap === 'peek' && pins.length === 0 ? 'floaty' : ''} snap={snap} onSnap={setSnap} peek={sheetPeek} half={preview ? 0.64 : 0.5} header={navigating ? navHeader : preview ? previewHeader : idleHeader} safeBottom={false} dock={!navigating && !(preview && route && snap === 'peek')}>
        {/* IDLE */}
        {!navigating && !preview && (
          <div className="space-y-4">
            {pins.length > 0 && (
              <section className="rise space-y-1">
                <div className="flex items-center justify-between px-1"><div className="label">{pinLabel} nearby · nearest first</div><button className="text-xs text-muted" onClick={() => setPins([])}>Clear</button></div>
                {pins.slice(0, 8).map((p) => <PlaceRow key={p.id} p={p} from={nav.position} onClick={() => choose(p)} icon="pin" units={st.units} />)}
              </section>
            )}
            <div className="grid grid-cols-4 gap-2">
              <QuickTile icon="home" label={home ? 'Home' : 'Set home'} tint="bg-accent/15 text-accent" onClick={() => goHome('home')} i={0} />
              <QuickTile icon="work" label={work ? 'Work' : 'Set work'} tint="bg-accent/15 text-accent" onClick={() => goHome('work')} i={1} />
              {parking
                ? <QuickTile icon="parking" label="My bike" tint="bg-violet-500/15 text-violet-300" onClick={goParking} i={2} />
                : <QuickTile icon="parking" label="Park here" tint="bg-violet-500/15 text-violet-300" onClick={parkHere} i={2} />}
              <QuickTile icon="route" label="Test loop" tint="bg-zinc-500/20 text-zinc-300" onClick={nav.planDemoLoop} i={3} />
              {QUICK.map((q, i) => <QuickTile key={q.k} icon={q.icon} label={busyKind === q.label ? 'Finding…' : q.label} tint={q.tint} disabled={!!busyKind} onClick={() => showNearby(q.k, q.label)} i={i + 4} />)}
              <QuickTile icon="share" label="Share me" tint="bg-teal-500/15 text-teal-300" onClick={() => share()} i={10} />
              <QuickTile icon="sos" label="SOS" tint="bg-red-500/20 text-red-400" onClick={() => setSos(true)} i={11} />
              <QuickTile icon="locate" label="Me" tint="bg-accent/15 text-accent" onClick={showMe} i={12} />
              <QuickTile icon="layers" label="Offline map" tint="bg-zinc-500/20 text-zinc-300" onClick={() => (location.hash = '#/settings')} i={13} />
              <QuickTile icon="bike" label="Riders" tint="bg-zinc-500/20 text-zinc-300" onClick={() => (location.hash = '#/garage')} i={14} />
              <QuickTile icon="search" label="Search" tint="bg-zinc-500/20 text-zinc-300" onClick={() => setSearchOpen(true)} i={15} />
            </div>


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
            {eng === 'osm' && (
              <div className="space-y-1.5">
                <div className="text-[13px] font-extrabold">Route source</div>
                <div className="seg">
                  {([['osm', 'Free · OSM'], ['google', 'Google · live traffic']] as const).map(([id, name]) => (
                    <button key={id} className={`press ${st.routeSource === id && (id === 'osm' || hasMapsKey) ? 'on' : ''}`} aria-pressed={st.routeSource === id}
                      onClick={() => {
                        if (id === 'google' && !hasMapsKey) { setToast('Google routes need your Google key: Settings → Maps → Routes from Google'); return; }
                        if (st.routeSource === id) return;
                        st.set('routeSource', id); if (nav.destination) void nav.plan(nav.destination, nav.via);
                      }}>{name}</button>))}
                </div>
              </div>
            )}
            {nav.routes.map((r, i) => (
              <RouteCard key={r.id} r={r} i={i} selected={i === nav.selected} badges={badges[i] ?? []} open={openRoute === i} units={st.units} tag={routeTag(i)}
                onSelect={() => { nav.select(i); setOpenRoute(null); }} onToggle={() => { setOpenRoute(openRoute === i ? null : i); setSnap('full'); }} />
            ))}

            {route && (
              <div className="space-y-2 pt-1">
                <button className="start-big press" onClick={() => { void askCompass(); nav.start(); }}><Icon name="play" size={20} /> Start</button>
              </div>
            )}
            {!nav.loading && nav.routes.length > 0 && <RideWeatherCard route={nav.routes[Math.max(0, nav.selected)]} />}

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
              <QuickTile icon="share" label="Share ETA" tint="bg-teal-500/15 text-teal-300" disabled={locked} onClick={() => share()} i={0} />
              <QuickTile icon="fuel" label="Fuel stop" tint="bg-amber-500/15 text-amber-400" disabled={locked} onClick={async () => setToast(await nav.addFuelStop())} i={1} />
              <QuickTile icon="route" label="Overview" tint="bg-sky-500/15 text-sky-300" disabled={locked} onClick={() => setSnap('full')} i={2} />
              <QuickTile icon="sos" label="SOS" tint="bg-red-500/20 text-red-400" onClick={() => setSos(true)} i={3} />
            </div>
            {locked && <div className="text-center text-xs text-amber-400">Eyes on the road. Some controls are locked while moving.</div>}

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

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} onPick={choose} bias={nav.position} saved={places.items} onSaveFav={(p) => { setFavEdit(undefined); setFavFor(p); }} />
      <FavouriteDialog place={favFor} existing={favEdit} onClose={() => { setFavFor(null); setFavEdit(undefined); }}
        onSave={(p) => { places.upsert(p); setToast(`Saved “${favName(p)}”`); }} onDelete={() => favEdit && places.remove(favEdit.id)} />
      <PasteHelp open={pasteHelp} onClose={() => setPasteHelp(false)} onPaste={() => setPasteOpen(true)} />
      <AddShortcut open={adding} onClose={() => setAdding(false)} bias={nav.position} onSave={(p) => { places.upsert(p); setToast(`Added “${favName(p)}”`); }} />
      <AccountSheet open={account} onClose={() => setAccount(false)} onMapType={() => setMapTypeOpen(true)} />
      <MapTypeSheet open={mapTypeOpen} onClose={() => setMapTypeOpen(false)} />
      <MusicPicker />
      <SearchOverlay open={pasteOpen} autoPaste title="Paste Google Maps link" onClose={() => setPasteOpen(false)} onPick={choose} bias={nav.position} saved={places.items} onSaveFav={(p) => { setFavEdit(undefined); setFavFor(p); }} />
      <SearchOverlay open={!!setKind} title={setKind === 'home' ? 'Set home' : 'Set work'} onClose={() => setSetKind(null)} onPick={(p) => setKind && saveAs(setKind, p)} bias={nav.position} saved={places.items.filter((x) => x.kind !== 'home' && x.kind !== 'work')} />
      <SearchOverlay open={stopSearch} title="Add a stop" onClose={() => setStopSearch(false)} onPick={(p) => nav.addVia(p)} bias={nav.position} saved={places.items} />
      <SosModal open={sos} onClose={() => setSos(false)} position={nav.position} contacts={contacts.items} rider={active.rider} />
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

/** ••• (map tools / ride tools) */
function Dots() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>;
}
