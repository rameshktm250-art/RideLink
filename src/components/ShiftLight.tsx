import { useEffect, useState } from 'react';
import { useTelemetry } from '../lib/ble/telemetry';
import { useSettings } from '../state/settings';

/**
 * KTM-style shift light, small, inside the speed card: a row of LEDs fills as the revs climb toward
 * your shift point, then strobes at the shift point. Nothing else on screen lights up.
 */
export function ShiftLeds() {
  const rpm = useTelemetry((t) => (t.status === 'live' ? t.rpm : null));
  const { shiftLight, shiftRpm } = useSettings();
  const [preview, setPreview] = useState(0); // demo revs while previewing from Settings
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      const t0 = performance.now();
      const step = (t: number) => { const k = (t - t0) / 2400; if (k >= 1) { setPreview(0); return; } setPreview(Math.round(shiftRpm - 1800 + Math.min(1, k * 1.6) * 2300)); raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    };
    window.addEventListener('rl:shift-preview', on);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('rl:shift-preview', on); };
  }, [shiftRpm]);
  const r = preview || (shiftLight ? rpm : null);
  if (!r && !preview) return shiftLight ? <div className="shift-leds idle" aria-hidden>{Array.from({ length: 6 }, (_, i) => <span key={i} />)}</div> : null;
  const ramp = 1500;
  const level = Math.max(0, Math.min(1, ((r ?? 0) - (shiftRpm - ramp)) / ramp));
  const shift = (r ?? 0) >= shiftRpm;
  const n = 6;
  return (
    <div className={`shift-leds ${shift ? 'strobe' : ''}`} aria-label={shift ? 'Shift now' : undefined}>
      {Array.from({ length: n }, (_, i) => {
        const lit = shift || level * n > i + 0.01;
        const c = i < 3 ? 'var(--accent)' : i < 5 ? '#ffb000' : '#ff2a2a';
        return <span key={i} className={lit ? 'lit' : ''} style={lit ? { background: c, boxShadow: `0 0 6px ${c}` } : undefined} />;
      })}
    </div>
  );
}
