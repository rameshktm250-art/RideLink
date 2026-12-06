import { useEffect, useState } from 'react';

/**
 * Live compass heading (degrees from north) from the phone's sensors, like the blue beam in Google Maps.
 * iPhone asks once for "Motion & Orientation" access; that request must come from a tap, so call
 * `askCompass()` from a button (we do it on ME and on the first touch of the map screen).
 */
let granted = false;
export async function askCompass(): Promise<boolean> {
  if (granted) return true;
  const D: any = (window as any).DeviceOrientationEvent;
  try {
    if (D && typeof D.requestPermission === 'function') granted = (await D.requestPermission()) === 'granted';
    else granted = !!D;
  } catch { granted = false; }
  if (granted) window.dispatchEvent(new Event('rl:compass'));
  return granted;
}

const norm = (a: number) => ((a % 360) + 360) % 360;

export function useCompass(enabled = true): number | null {
  const [deg, setDeg] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let smooth: number | null = null, shown: number | null = null, last = 0;
    const on = (e: DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number }) => {
      let h: number | null = null;
      if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading; // iPhone: true heading
      else if (e.absolute && e.alpha != null) h = norm(360 - e.alpha);                                            // Android/Chrome
      if (h == null) return;
      // screen rotated to landscape: compass is relative to the top of the phone
      const so = (screen.orientation?.angle ?? (window as any).orientation ?? 0) as number;
      h = norm(h + so);
      // low-pass filter across the 359→0 wrap, then update at most ~12×/s and only for visible changes
      if (smooth == null) smooth = h; else { const d = ((h - smooth + 540) % 360) - 180; smooth = norm(smooth + d * 0.25); }
      const now = performance.now();
      if (now - last < 80) return;
      if (shown != null && Math.abs(((smooth - shown + 540) % 360) - 180) < 2) return;
      last = now; shown = smooth; setDeg(Math.round(smooth));
    };
    const evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    const attach = () => window.addEventListener(evt as any, on as any, true);
    attach();
    window.addEventListener('rl:compass', attach);
    return () => { window.removeEventListener(evt as any, on as any, true); window.removeEventListener('rl:compass', attach); };
  }, [enabled]);
  return deg;
}
