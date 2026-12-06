import { useEffect, useState } from 'react';
import { useSettings } from '../state/settings';
import { useNav } from '../state/nav';
import { resolveDark } from './sun';
export { resolveDark, isNight, sunTimes } from './sun';

/** The theme actually in use (follows the sun when set to Auto). Rechecks every minute. */
export function useIsDark(): boolean {
  const theme = useSettings((s) => s.theme);
  const pos = useNav((n) => (n.position ? `${n.position.lat.toFixed(1)},${n.position.lng.toFixed(1)}` : ''));
  const [tick, setTick] = useState(0);
  useEffect(() => { if (theme !== 'auto') return; const t = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(t); }, [theme]);
  const at = pos ? { lat: +pos.split(',')[0], lng: +pos.split(',')[1] } : null;
  void tick;
  return resolveDark(theme, Date.now(), at);
}
