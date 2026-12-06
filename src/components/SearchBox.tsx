import { useEffect, useRef, useState } from 'react';
import { autocomplete, placeDetails, type Suggestion } from '../lib/maps/places';
import type { Place } from '../lib/nav/types';
import type { LatLng } from '../lib/geo';
import { useSettings } from '../state/settings';

export function SearchBox({ bias, onPick, placeholder = 'Search address, landmark or business' }: { bias: LatLng | null; onPick: (p: Place) => void; placeholder?: string }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const region = useSettings((s) => s.region);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);

  const biasRef = useRef(bias); biasRef.current = bias;
  useEffect(() => {
    clearTimeout(t.current);
    if (q.trim().length < 2) { setList([]); return; }
    t.current = setTimeout(async () => {
      try { setList(await autocomplete(q, biasRef.current ?? undefined, region)); setErr(null); }
      catch (e: any) { setErr(e.message); setList([]); }
    }, 250);
    return () => clearTimeout(t.current);
  }, [q, region]); // eslint-disable-line

  const pick = async (s: Suggestion) => {
    setBusy(true);
    try { const p = await placeDetails(s); setQ(''); setList([]); onPick(p); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Search destination" enterKeyHint="search" />
        {busy && <span className="text-xs text-muted">…</span>}
      </div>
      {err && <div className="mt-1 text-xs text-red-400">{err}</div>}
      {list.length > 0 && (
        <ul className="card fade-in absolute left-0 right-0 z-20 mt-2 max-h-72 overflow-auto">
          {list.map((s) => (
            <li key={s.placeId}>
              <button className="w-full border-b border-line px-4 py-3 text-left last:border-0 active:bg-panel2" onClick={() => pick(s)}>
                <div className="font-semibold">{s.main}</div>
                <div className="truncate text-xs text-muted">{s.secondary}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
