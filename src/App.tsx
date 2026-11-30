import { Navigate as Redirect, Route, Routes } from 'react-router-dom';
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
import { useEffect } from 'react';
import { useNav } from './state/nav';
import { useCollection } from './state/data';
import type { Trip } from './lib/data/types';

export default function App() {
  const { user, loading } = useAuth();
  const trips = useCollection<Trip>('trips');
  const pending = useNav((n) => n.pendingTrip);
  const navigating = useNav((n) => n.mode === 'navigating');
  useEffect(() => {
    if (pending && user) { trips.upsert(pending); useNav.getState().ackTrip(); }
  }, [pending]); // eslint-disable-line
  if (loading) return <div className="grid h-full place-items-center text-muted">Loading…</div>;
  if (!user) return <Login />;
  return (
    <>
      <Routes>
        <Route path="/" element={<NavigatePage />} />
        <Route path="/garage" element={<Garage />} />
        <Route path="/connect" element={<Connect />} />
        <Route path="/places" element={<Places />} />
        <Route path="/rides" element={<Rides />} />
        <Route path="/maintenance" element={<Maintenance />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Redirect to="/" replace />} />
      </Routes>
      {!navigating && <BottomNav />}
    </>
  );
}
