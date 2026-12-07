import { useEffect, useState } from 'react';

/** Gen3 Connect icon (B3): orange route sweeping up into an arrow, "Gen 3" label. Original artwork. */
export function GenIcon({ size = 64, label = true, rounded = true }: { size?: number; label?: boolean; rounded?: boolean }) {
  const id = `g3${size}${label ? 'l' : ''}`;
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" aria-hidden="true" style={rounded ? { borderRadius: size * 0.225 } : undefined}>
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b2e35" /><stop offset=".6" stopColor="#15171b" /><stop offset="1" stopColor="#0a0b0d" /></linearGradient>
        <radialGradient id={`${id}h`} cx=".62" cy=".42" r=".55"><stop offset="0" stopColor="#ff6a00" stopOpacity=".32" /><stop offset="1" stopColor="#ff6a00" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}r`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#ff7a10" /><stop offset=".6" stopColor="#ff8a22" /><stop offset="1" stopColor="#ffb055" /></linearGradient>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffb055" /><stop offset="1" stopColor="#ff6a00" /></linearGradient>
        <filter id={`${id}b`}><feGaussianBlur stdDeviation="9" /></filter>
      </defs>
      <rect width="400" height="400" fill={`url(#${id}bg)`} />
      <circle cx="250" cy="170" r="210" fill={`url(#${id}h)`} />
      <path d="M-10 300 L410 220" stroke="#fff" strokeOpacity=".05" strokeWidth="16" />
      <path d="M120 -10 L180 410" stroke="#fff" strokeOpacity=".04" strokeWidth="12" />
      <path d="M92 318 C 92 236, 226 262, 226 176" fill="none" stroke="#ff6a00" strokeWidth="54" strokeLinecap="round" opacity=".35" filter={`url(#${id}b)`} />
      <path className="gi-route" d="M92 318 C 92 236, 226 262, 226 176" fill="none" stroke={`url(#${id}r)`} strokeWidth="32" strokeLinecap="round" />
      <path className="gi-head" d="M226 70 L292 182 Q296 190 288 188 L226 164 L164 188 Q156 190 160 182 Z" fill={`url(#${id}a)`} />
      <path d="M226 70 L292 182 Q296 190 288 188 L226 164 Z" fill="#000" opacity=".12" />
      <circle cx="92" cy="318" r="27" fill="#fff" /><circle cx="92" cy="318" r="12" fill="#ff6a00" />
      {label && <text x="350" y="352" textAnchor="end" fontFamily="Poppins, sans-serif" fontWeight="800" fontSize="46" fill="#fff" letterSpacing="-1">Gen <tspan fill="#ff7a10">3</tspan></text>}
    </svg>
  );
}

/** kept for older imports: the small brand mark is now the Gen3 Connect icon */
export const Mark = ({ size = 64 }: { size?: number }) => <GenIcon size={size} label={false} />;

/** Fixed intro text. Not configurable anywhere in the app. */
const POWERED_BY = 'RoMi';

/**
 * Opening intro (mockup 10, ~1.9 s): an orange light streak sweeps across, the icon punches in with a bounce and its route draws itself,
 * "Gen3 Connect" slides up, then speed lines wipe across to reveal the map. "POWERED BY RoMi" always shows. Tap to skip.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t1 = setTimeout(() => setLeaving(true), reduce ? 900 : 1900);
    const t2 = setTimeout(onDone, reduce ? 1000 : 2500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onDone]);
  const skip = () => { setLeaving(true); setTimeout(onDone, 500); };

  return (
    <div className={`g3-intro ${leaving ? 'leave' : ''}`} onClick={skip} role="dialog" aria-label="Gen3 Connect intro">
      <span className="g3-streak" />
      <div className="g3-core">
        <div className="g3-icon"><GenIcon size={128} /></div>
        <div className="g3-name">Gen3 <span>Connect</span></div>
        <div className="g3-tag">RIDE · LINK · RACE</div>
      </div>
      <div className="g3-wipe">{Array.from({ length: 7 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 35}ms` }} />)}</div>
      <div className="g3-by">POWERED BY <b>{POWERED_BY}</b></div>
    </div>
  );
}
