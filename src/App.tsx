import { Navigate as Redirect, Route, Routes, useLocation } from 'react-router-dom';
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
import Settings from './pages/Settings';
import { useEffect, useState } from 'react';
import { Splash } from './components/Splash';
import { useNav } from './state/nav';
import { useCollection } from './state/data';
import type { Trip } from './lib/data/types';

export default function App() {
  const { user, loading } = useAuth();
  const trips = useCollection<Trip>('trips');
  const pending = useNav((n) => n.pendingTrip);
  const navigating = useNav((n) => n.mode === 'navigating');
  const [intro, setIntro] = useState(true); // the intro always plays on launch
  // slide pages left/right in tab order, like turning pages
  const loc = useLocation();
  const ORDER = ['/', '/garage', '/connect', '/places', '/rides', '/settings', '/maintenance'];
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
  }, [user]);
  const splash = intro ? <Splash onDone={() => setIntro(false)} /> : null;
  if (loading) return <>{splash}<div className="grid h-full place-items-center text-muted">Loading…</div></>;
  if (!user) return <>{splash}<Login /></>;
  return (
    <>
      {splash}
      <div key={loc.pathname} className={`page-anim ${dir.current}`}>
      <Routes location={loc}>
        <Route path="/" element={<NavigatePage />} />
        <Route path="/garage" element={<Garage />} />
        <Route path="/connect" element={<Connect />} />
        <Route path="/places" element={<Places />} />
        <Route path="/rides" element={<Rides />} />
        <Route path="/maintenance" element={<Maintenance />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Redirect to="/" replace />} />
      </Routes>
      </div>
      {!navigating && <BottomNav />}
    </>
  );
}
