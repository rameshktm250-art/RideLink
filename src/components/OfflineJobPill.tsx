import { useLocation, useNavigate } from 'react-router-dom';
import { useOfflineJob } from '../lib/maps/offlineJob';

/** Small progress pill on every other screen while an offline map downloads; tap to open Offline maps. */
export function OfflineJobPill() {
  const job = useOfflineJob();
  const loc = useLocation();
  const go = useNavigate();
  // on the map the download shows as a ring around the ••• button instead (never over other buttons)
  if (loc.pathname === '/offline' || loc.pathname === '/') return null;
  if (!job.running && !job.msg) return null;
  const pct = job.prog ? Math.floor((job.prog.done / Math.max(1, job.prog.total)) * 100) : 0;
  return (
    <div className="dl-pill pop" role="status">
      <button className="press flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => go('/offline')}>
        {job.running ? <span className="dl-dot" /> : job.ok ? <span className="text-green-500">✓</span> : <span className="text-amber-400">!</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-semibold">{job.running ? `Downloading ${job.name} · ${pct}%` : job.msg}</span>
          {job.running && <span className="dl-bar"><i style={{ transform: `scaleX(${pct / 100})` }} /></span>}
        </span>
      </button>
      <button className="press px-1 text-[13px] opacity-60" onClick={() => (job.running ? job.stop() : job.clearMsg())} aria-label={job.running ? 'Stop download' : 'Dismiss'}>✕</button>
    </div>
  );
}
