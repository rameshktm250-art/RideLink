import { useEffect, useState } from 'react';

/** Original RideLink mark: two slanted blades forming a forward chevron. */
export function Mark({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="6,8 30,8 50,32 30,56 6,56 26,32" fill="var(--accent)" />
      <polygon points="30,8 44,8 64,32 44,56 30,56 50,32" fill="#ffffff" />
    </svg>
  );
}

/** Austrian flag: red–white–red horizontal stripes. */
const Flag = () => (
  <svg width="36" height="24" viewBox="0 0 36 24" aria-label="Austrian flag" role="img" className="splash-flag">
    <rect width="36" height="8" fill="#c8102e" /><rect y="8" width="36" height="8" fill="#fff" /><rect y="16" width="36" height="8" fill="#c8102e" />
  </svg>
);

/** Fixed intro text. Not configurable anywhere in the app. */
const TAGLINE = 'BUILT TO RIDE';
const POWERED_BY = 'RoMi';

/**
 * Opening intro (always shown, cannot be turned off or edited): orange/black slashes sweep across, the wordmark slides in, the tagline and
 * "Powered by RoMi" follow, then the whole panel slides away. Tap to skip. About 2.6 s.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const tagline = TAGLINE;
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t1 = setTimeout(() => setLeaving(true), reduce ? 900 : 2300);
    const t2 = setTimeout(onDone, reduce ? 1000 : 2850);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onDone]);
  const skip = () => { setLeaving(true); setTimeout(onDone, 450); };

  return (
    <div className={`splash ${leaving ? 'leave' : ''}`} onClick={skip} role="dialog" aria-label="RideLink intro">
      <span className="slash s1" /><span className="slash s2" /><span className="slash s3" />
      <div className="splash-core">
        <div className="splash-mark"><Mark size={84} /></div>
        <div className="splash-word ktm-num">RIDE<span>LINK</span></div>
        <div className="splash-tag"><Flag /><span>{tagline}</span></div>
        <div className="splash-by">POWERED BY <b>{POWERED_BY}</b></div>
      </div>
      <div className="splash-bar"><span /></div>
    </div>
  );
}
