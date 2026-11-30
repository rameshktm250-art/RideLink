import { useEffect, useState } from 'react';
import { useTelemetry, isFresh } from '../lib/ble/telemetry';
import { useSettings } from '../state/settings';

const N = 44;            // blades
const START = 135;       // degrees, clockwise from +x (screen coords)
const SWEEP = 270;
const ORANGE = '#ff8a00';

const pt = (a: number, r: number) => { const t = (a * Math.PI) / 180; return [100 + r * Math.cos(t), 100 + r * Math.sin(t)]; };
function blade(i: number, rIn: number, rOut: number) {
  const step = SWEEP / N, gap = step * 0.28;
  const a0 = START + i * step + gap / 2, a1 = START + (i + 1) * step - gap / 2;
  // blades lean forward a little: the outer edge is shifted by a few degrees ("rotor" look)
  const lean = 2.2;
  const pts = [pt(a0, rIn), pt(a1, rIn), pt(a1 + lean, rOut), pt(a0 + lean, rOut)];
  return pts.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' ');
}
function bladeColour(frac: number, redFrac: number) {
  if (frac >= redFrac) return '#ef4444';
  if (frac >= redFrac - 0.18) return ORANGE;
  // cool → warm across the band
  const t = frac / Math.max(0.01, redFrac - 0.18);
  const c = [Math.round(120 + 135 * t), Math.round(200 - 40 * t), Math.round(255 - 200 * t)];
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/**
 * "Rotor" cluster: a 270° blade tachometer around a digital speedo, with a hex gear badge.
 * Speed turns orange above the rider's speed alert. RPM/gear come from the bike when it streams them,
 * are marked SIM during test rides, and are never invented on a real ride.
 */
export function RideCluster({ speedKmh, size = 170, compact = false }: { speedKmh: number; size?: number; compact?: boolean }) {
  const tel = useTelemetry();
  const st = useSettings();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);

  const live = tel.source != null && isFresh(tel);
  const rpm = live ? tel.rpm : null;
  const gear = live ? tel.gear : null;
  const bikeSpeed = live && tel.source === 'bike' && tel.wheelKmh != null ? tel.wheelKmh : null;
  const speed = Math.max(0, Math.round(bikeSpeed ?? speedKmh));
  const over = st.speedAlertKmh > 0 && speed > st.speedAlertKmh;
  const max = Math.max(4000, st.rpmMax);
  const redFrac = Math.min(1, st.redlineRpm / max);
  const lit = rpm != null ? Math.round((Math.min(rpm, max) / max) * N) : 0;
  const shift = rpm != null && rpm >= st.redlineRpm - 400;
  const ticks = Array.from({ length: Math.floor(max / 1000) + 1 }, (_, k) => k);

  const status = tel.source === 'sim' ? 'SIM' : live ? 'BIKE' : tel.status === 'unsupported' ? 'NO RPM' : tel.status === 'waiting' ? 'WAITING' : 'GPS';
  const statusHint = tel.source === 'sim' ? 'Test ride: simulated engine' : live ? 'Live from your bike' : tel.status === 'unsupported' ? 'This bike does not send RPM' : tel.status === 'waiting' ? 'Asked the bike for RPM…' : 'Start the dashboard link for RPM';

  return (
    <div className={`cluster ${over ? 'over' : ''} ${shift ? 'shift' : ''}`} style={{ width: size, height: size }} role="img"
      aria-label={`Speed ${speed} km/h${rpm != null ? `, ${rpm} rpm` : ''}${gear != null ? `, gear ${gear === 0 ? 'neutral' : gear}` : ''}`}>
      <svg viewBox="0 0 200 200" width={size} height={size}>
        <defs>
          <radialGradient id="cl-bg" cx="50%" cy="45%" r="60%"><stop offset="0%" stopColor="#1d1f25" /><stop offset="100%" stopColor="#07080a" /></radialGradient>
          <filter id="cl-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <circle cx="100" cy="100" r="98" fill="url(#cl-bg)" stroke={over ? ORANGE : '#2a2d34'} strokeWidth="2.5" className="cl-rim" />
        {/* blades */}
        {Array.from({ length: N }, (_, i) => {
          const frac = (i + 0.5) / N;
          const on = i < lit;
          return <polygon key={i} points={blade(i, 70, 90)} fill={on ? bladeColour(frac, redFrac) : frac >= redFrac ? '#3a1414' : '#22252c'} filter={on ? 'url(#cl-glow)' : undefined} style={{ transition: 'fill .18s' }} />;
        })}
        {/* rpm numerals */}
        {!compact && ticks.map((k) => {
          const a = START + (k * 1000 / max) * SWEEP;
          const [x, y] = pt(a, 59);
          return <text key={k} x={x} y={y + 3} textAnchor="middle" fontSize="9" fontWeight="700" fill={k * 1000 >= st.redlineRpm ? '#ef4444' : '#8b8f99'} fontFamily="var(--font-display)">{k}</text>;
        })}
        {/* speed */}
        <text x="100" y={compact ? 112 : 108} textAnchor="middle" fontSize={compact ? 50 : 54} fontWeight="800" fill={over ? ORANGE : '#f4f4f5'} fontFamily="var(--font-display)" className="cl-speed">{speed}</text>
        <text x="100" y={compact ? 128 : 125} textAnchor="middle" fontSize="9" fontWeight="800" letterSpacing="2" fill={over ? ORANGE : '#8b8f99'}>{over ? 'SLOW DOWN' : 'KM/H'}</text>
        {/* rpm readout */}
        {!compact && <text x="100" y="141" textAnchor="middle" fontSize="9" fontWeight="700" fill="#9aa0aa" fontFamily="var(--font-display)" letterSpacing="1">{rpm != null ? `${rpm.toLocaleString()} RPM` : 'RPM ×1000'}</text>}
        {/* gear hex */}
        <g transform={`translate(100 ${compact ? 160 : 158})`}>
          <polygon points="-15,0 -7.5,-13 7.5,-13 15,0 7.5,13 -7.5,13" fill={gear == null ? '#17181c' : gear === 0 ? '#14532d' : '#111'} stroke={gear == null ? '#2a2d34' : ORANGE} strokeWidth="2" />
          <text y="6" textAnchor="middle" fontSize="17" fontWeight="800" fill={gear == null ? '#555' : gear === 0 ? '#4ade80' : '#fff'} fontFamily="var(--font-display)">{gear == null ? '–' : gear === 0 ? 'N' : gear}</text>
        </g>
        {/* source tag */}
        <text x="100" y={compact ? 190 : 186} textAnchor="middle" fontSize="7.5" fontWeight="800" letterSpacing="1.5" fill={status === 'BIKE' ? '#4ade80' : status === 'SIM' ? '#fbbf24' : '#6b6f78'}>{status}</text>
      </svg>
      {!compact && <div className="mt-1 text-center text-xs text-muted">{statusHint}</div>}
    </div>
  );
}

/** Small extra readouts when the bike streams them. */
export function EngineStats() {
  const t = useTelemetry();
  if (t.source !== 'bike' || !isFresh(t, 15000)) return null;
  const items: [string, string][] = [];
  if (t.coolantC != null) items.push(['Coolant', `${Math.round(t.coolantC)}°C`]);
  if (t.voltage != null) items.push(['Battery', `${t.voltage.toFixed(1)} V`]);
  if (t.fuelRaw != null) items.push(['Fuel (raw)', `${t.fuelRaw}`]);
  if (!items.length) return null;
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map(([l, v]) => <div key={l} className="rounded-2xl bg-panel2 p-2 text-center"><div className="label">{l}</div><div className="display text-xl">{v}</div></div>)}
    </div>
  );
}
