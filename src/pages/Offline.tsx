import { useNavigate } from 'react-router-dom';
import { OfflineMaps } from '../components/OfflineMaps';

/** Offline maps screen (mockup 3): one on/off switch, Wi-Fi-only, downloaded list, one download button. */
export default function Offline() {
  const go = useNavigate();
  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-[calc(var(--safe-area-inset-top, env(safe-area-inset-top))+12px)]">
      <div className="flex items-center gap-2 px-1 pb-3">
        <button className="press -ml-1 px-1 text-[26px] leading-none text-accent" onClick={() => go(-1)} aria-label="Back">‹</button>
        <h1 className="text-[19px] font-bold">Offline maps</h1>
      </div>
      <OfflineMaps />
    </div>
  );
}
