import { useEffect, useRef } from 'react';
import type { Bike } from '../lib/data/types';
import { useCollection } from '../state/data';
import { useActiveRider } from './Riders';
import { useTelemetry, isFresh } from '../lib/ble/telemetry';
import { useNav } from '../state/nav';
import { haversine } from '../lib/geo';

/**
 * Keeps the bike's odometer in the app up to date by itself.
 * While the dashboard link is on, distance comes from the bike's own wheel-speed sensor (the same sensor the TFT
 * uses); otherwise from GPS while moving. Set the odometer once to match the TFT, and it follows from then on.
 * (The dashboard link does not publish the TFT's odometer reading itself, so it is counted rather than read.)
 */
export function OdometerSync() {
  const { bike } = useActiveRider();
  const bikes = useCollection<Bike>('bikes');
  const pendingKm = useRef(0);
  const bikeRef = useRef<Bike | undefined>(bike);
  bikeRef.current = bike;

  const flush = (force = false) => {
    const b = bikeRef.current; if (!b) { pendingKm.current = 0; return; }
    if (pendingKm.current < (force ? 0.05 : 0.5)) return;
    const add = pendingKm.current; pendingKm.current = 0;
    bikes.upsert({ ...b, odometerKm: Math.round((b.odometerKm + add) * 10) / 10 });
  };

  useEffect(() => {
    // bike wheel sensor
    let lastT = 0;
    const offTel = useTelemetry.subscribe((t) => {
      if (t.source !== 'bike' || t.wheelKmh == null || !isFresh(t)) { lastT = 0; return; }
      const now = t.ts || Date.now();
      if (lastT && now > lastT) pendingKm.current += (t.wheelKmh * Math.min(2, (now - lastT) / 1000)) / 3600;
      lastT = now;
    });
    // GPS when the bike isn't connected (never during test rides)
    let lastPos: { lat: number; lng: number } | null = null;
    const offNav = useNav.subscribe((n) => {
      const tel = useTelemetry.getState();
      if (n.simulating || (tel.source === 'bike' && isFresh(tel))) { lastPos = null; return; }
      if (!n.position || n.position === lastPos) return;
      if (lastPos && n.liveSpeedKmh > 5 && (n.accuracy ?? 99) < 40) {
        const d = haversine(lastPos, n.position);
        if (d < 300) pendingKm.current += d / 1000; // ignore GPS jumps
      }
      lastPos = n.position;
    });
    const t = setInterval(() => flush(), 20000);
    const hide = () => flush(true);
    document.addEventListener('visibilitychange', hide);
    return () => { offTel(); offNav(); clearInterval(t); document.removeEventListener('visibilitychange', hide); flush(true); };
  }, []); // eslint-disable-line
  return null;
}
