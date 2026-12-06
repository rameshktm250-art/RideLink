import { useEffect, useState } from 'react';
import { useTelemetry } from '../lib/ble/telemetry';
import { useSettings } from '../state/settings';

/**
 * KTM-style shift light. As revs climb toward your shift point a row of LEDs fills along the top;
 * at the shift point the screen edges flash. Only the borders light up, so the map stays visible,
 * and it never blocks taps.
 */
export function ShiftLight() {
  const rpm = useTelemetry((t) => (t.status === 'live' ? t.rpm : null));
  const { shiftLight, shiftRpm } = useSettings();
  const [preview, setPreview] = useState(0); // demo RPM while previewing from Settings
  useEffect(() => {
    const on = () => {
      const t0 = performance.now(); let raf = 0;
      const step = (t: number) => { const k = (t - t0) / 2200; if (k >= 1) { setPreview(0); return; } setPreview(Math.round(shiftRpm - 1800 + Math.min(1, k * 1.6) * 2300)); raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
    };
    window.addEventListener('rl:shift-preview', on);
    return () => window.removeEventListener('rl:shift-preview', on);
  }, [shiftRpm]);
  const r = preview || (shiftLight ? rpm : null);
  if (!r) return null;
  const ramp = 1500;
  const level = Math.max(0, Math.min(1, (r - (shiftRpm - ramp)) / ramp));
  const shift = r >= shiftRpm;
  if (level <= 0) return null;
  const leds = 10;
  return (
    <div className={`shift-light ${shift ? 'shift' : ''}`} aria-hidden>
      <div className="shift-leds">
        {Array.from({ length: leds }, (_, i) => {
          const lit = shift || level * leds > i;
          const c = i < 5 ? 'var(--accent)' : i < 8 ? '#ffb000' : '#ff2a2a';
          return <span key={i} style={{ background: lit ? (shift ? '#fff' : c) : 'transparent', boxShadow: lit ? `0 0 10px ${shift ? '#fff' : c}` : 'none' }} />;
        })}
      </div>
    </div>
  );
}
