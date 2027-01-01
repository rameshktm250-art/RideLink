import { startLiveActivity } from './lib/native/liveActivity';
import { startSiriCommands } from './lib/native/siri';
import { OfflineJobPill } from './components/OfflineJobPill';
import { Navigate as Redirect, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useRef } from 'react';
import { useAuth } from './lib/auth/AuthContext';
import { BottomNav } from './components/BottomNav';
import Login from './pages/Login';
import NavigatePage from './pages/Navigate';
import Garage from './pages/Garage';
import Connect from './pages/Connect';
import Places from './pages/Places';
import Rides from './pages/Rides';
import Maintenance from './pages/Maintenance';
import Vault from './pages/Vault';
import Settings from './pages/Settings';
import Offline from './pages/Offline';
import { EdgeBack } from './components/EdgeBack';
import Updates from './pages/Updates';
import DataBackup from './pages/DataBackup';
import Ktm, { KtmBike, KtmShop } from './pages/Ktm';
import About from './pages/About';
import { startUpdates } from './lib/native/updates';
import { startRadio } from './lib/native/radio';
startRadio(); startLiveActivity(); startSiriCommands();
void startUpdates();
import { useEffect, useState } from 'react';
import { Splash } from './components/Splash';
import { GlowField } from './components/GlowField';
import { useIsDark } from './lib/theme';
import { OdometerSync } from './components/OdometerSync';
import { startAutoDash } from './lib/ble/autoDash';
import { recoveredLaunch, startHeartbeat, saveResume, readResume, switchedToLite, crumb } from './lib/native/crashGuard';
import { useNav } from './state/nav';
import { useCollection } from './state/data';
import type { Trip } from './lib/data/types';

export default function App() {
  const { user, loading } = useAuth();
  const trips = useCollection<Trip>('trips');
  const pending = useNav((n) => n.pendingTrip);
  const navigating = useNav((n) => n.mode === 'navigating');
  const previewing = useNav((n) => n.mode === 'preview');
  // RULE: the intro plays every time the app is opened. Every start of the app plays it, including when iOS
  // closed the app in the background and it starts again (earlier builds skipped it then; that was the bug).
  const [intro, setIntro] = useState(true);
  // iPhone usually keeps the app running in the background (GPS / Bluetooth), so opening it again is a "resume":
  // play the intro then too. Not mid-ride, and not for a quick glance at notifications / Control Centre.
  useEffect(() => {
    let hiddenAt = 0;
    const away = () => { if (!hiddenAt) hiddenAt = Date.now(); };
    const back = () => {
      if (hiddenAt && Date.now() - hiddenAt > 5 * 60_000 && useNav.getState().mode !== 'navigating') setIntro(true);
      hiddenAt = 0;
    };
    const vis = () => (document.visibilityState === 'hidden' ? away() : back());
    const show = (e: PageTransitionEvent) => { if (e.persisted && hiddenAt && Date.now() - hiddenAt > 5 * 60_000) setIntro(true); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', away);
    window.addEventListener('pageshow', show);
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', away); window.removeEventListener('pageshow', show); };
  }, []);
  // slide pages left/right in tab order, like turning pages
  const isDark = useIsDark();
  useEffect(() => { document.documentElement.classList.toggle('dark', isDark); }, [isDark]);
  const loc = useLocation();
  const ORDER = ['/', '/garage', '/rides', '/maintenance', '/ktm', '/places', '/connect', '/settings'];
  const prev = useRef(loc.pathname);
  const dir = useRef<'fwd' | 'back'>('fwd');
  if (prev.current !== loc.pathname) {
    dir.current = ORDER.indexOf(loc.pathname) >= ORDER.indexOf(prev.current) ? 'fwd' : 'back';
    prev.current = loc.pathname;
  }
  useEffect(() => {
    if (pending && user) { trips.upsert(pending); useNav.getState().ackTrip(); }
  }, [pending, user]); // eslint-disable-line
  // after sign-in: rescue a ride cut short by the app closing, and start auto-record's low-power watch
  useEffect(() => {
    if (!user) return;
    useNav.getState().recoverRide();
    useNav.getState().watchLocation();
    useNav.getState().syncAutoRecord();
    startAutoDash(); // connect to the bike + dashboard handshake, hands-free
    // iOS reloaded the view mid-use: bring back the route preview or the navigation that was running
    const r = recoveredLaunch ? readResume() : null;
    if (r) void useNav.getState().plan(r.dest, r.via).then(() => {
      const n = useNav.getState();
      if (r.selected > 0 && r.selected < n.routes.length) n.select(r.selected);
      if (r.navigating && n.routes.length) n.start({ simulate: r.simulating });
    });
  }, [user]);
  // remember what is on screen so a reload can restore it
  useEffect(() => { crumb(`screen ${loc.pathname}`); }, [loc.pathname]);
  const [liteNote, setLiteNote] = useState(switchedToLite);
  useEffect(() => { if (!liteNote) return; const t = setTimeout(() => setLiteNote(false), 9000); return () => clearTimeout(t); }, [liteNote]);
  useEffect(() => {
    startHeartbeat();
    const tap = (e: Event) => { const el = (e.target as HTMLElement)?.closest('button,a,[role=button]'); if (el) crumb(`tap ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}`); };
    document.addEventListener('click', tap, true);
    let key = '';
    return useNav.subscribe((n) => {
      const k = `${n.mode}|${n.destination?.id}|${n.via.length}|${n.selected}`;
      if (k === key) return; key = k; crumb(`nav ${n.mode} ${n.destination?.name ?? ''} route ${n.selected}`);
      if (n.mode === 'idle' || !n.destination) saveResume(null);
      else saveResume({ dest: n.destination, via: n.via, selected: n.selected, navigating: n.mode === 'navigating', simulating: n.simulating, ts: Date.now() });
    });
  }, []);
  const splash = intro ? <Splash onDone={() => setIntro(false)} /> : null;
  if (loading) return <>{splash}<div className="grid h-full place-items-center text-muted">Loading…</div></>;
  if (!user) return <>{splash}<Login /></>;
  return (
    <>
      {splash}
      <OdometerSync />
      {liteNote && <div className="pop fixed inset-x-4 z-[80] mx-auto max-w-md rounded-2xl bg-black/90 px-4 py-3 text-center text-sm text-white" style={{ top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 70px)' }} onClick={() => setLiteNote(false)}>
        The phone closed the 3D map to save memory, so Gen3 Connect switched to the light map to keep running. Your route is back. (Settings → Map style to change.)</div>}
      {/* the map stays alive under every other tab: coming back to it no longer rebuilds (reloads) the whole map */}
      <div className={`map-keep ${loc.pathname === '/' ? '' : 'away'}`} aria-hidden={loc.pathname !== '/'}><NavigatePage /></div>
      {loc.pathname !== '/' && <div key={loc.pathname} className={`page-anim ${dir.current}`}>
      {loc.pathname !== '/about' && <GlowField count={5} className="gf-page" />}
      <Routes location={loc}>
        <Route path="/" element={null} />
        <Route path="/garage" element={<Garage />} />
        <Route path="/connect" element={<Connect />} />
        <Route path="/places" element={<Places />} />
        <Route path="/ktm" element={<Ktm />} />
        <Route path="/ktm/bike/:id" element={<KtmBike />} />
        <Route path="/ktm/shop/:id" element={<KtmShop />} />
        <Route path="/about" element={<About />} />
        <Route path="/rides" element={<Rides />} />
        <Route path="/maintenance" element={<Maintenance />} />
        <Route path="/vault" element={<Vault />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/offline" element={<Offline />} />
        <Route path="/updates" element={<Updates />} />
        <Route path="/data" element={<DataBackup />} />
        <Route path="*" element={<Redirect to="/" replace />} />
      </Routes>
      </div>}
      {!navigating && !(previewing && loc.pathname === '/') && !/^\/(ktm\/(bike|shop)|about)/.test(loc.pathname) && <BottomNav />}
      <EdgeBack />
    </>
  );
}
