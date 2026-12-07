import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { autocomplete, placeDetails, type Suggestion } from '../../lib/maps/places';
import { isGoogleMapsLink } from '../../lib/maps/googleLink';
import { parseLocationText } from '../../lib/maps/osm';
import { Capacitor } from '@capacitor/core';
import { favName } from './FavouriteDialog';
import type { Place } from '../../lib/nav/types';
import type { LatLng } from '../../lib/geo';
import { haversine } from '../../lib/geo';
import { formatDistance } from '../../lib/format';
import type { SavedPlace } from '../../lib/data/types';
import { useSettings } from '../../state/settings';
import { Icon, type IconName } from '../Icon';

/** Full-screen search: type an address, landmark or business; saved places underneath. */
export function SearchOverlay({ open, onClose, onPick, bias, saved, title = 'Where to?', autoPaste = false, onSaveFav }: {
  open: boolean; onClose: () => void; onPick: (p: Place) => void; bias: LatLng | null; saved: SavedPlace[]; title?: string; autoPaste?: boolean;
  /** ☆ next to each result: save it as a named favourite without navigating */
  onSaveFav?: (p: Place) => void;
}) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const pasteRef = useRef<() => Promise<void>>(async () => {});
  const region = useSettings((s) => s.region);
  const input = useRef<HTMLInputElement>(null);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => { if (open) { setQ(''); setList([]); setErr(null); if (autoPaste) void pasteRef.current(); else setTimeout(() => input.current?.focus(), 80); } }, [open]); // eslint-disable-line
  // GPS moves all the time: read the latest position for bias, but never re-run a search because of it
  const biasRef = useRef(bias); biasRef.current = bias;
  useEffect(() => {
    clearTimeout(t.current);
    if (!open) return; // a closed overlay must never search (and never pick a place) again
    if (q.trim().length < 3) { setList([]); setBusy(false); setSearched(false); return; }
    setBusy(true);
    t.current = setTimeout(async () => {
      try {
        const res = await autocomplete(q, biasRef.current ?? undefined, region);
        setList(res); setErr(null); setSearched(true);
        // a pasted Google Maps link / coordinates: go straight to the route, no extra tap
        const isLink = isGoogleMapsLink(q) || !!parseLocationText(q);
        if (isLink && res.length === 1 && res[0].place) { setQ(''); onPick(res[0].place); onClose(); }
      }
      catch (e: any) { setErr(e.message); setList([]); setSearched(true); }
      finally { setBusy(false); }
    }, isGoogleMapsLink(q) || parseLocationText(q) ? 0 : 350); // links resolve at once; typing is debounced for the free search server
    return () => clearTimeout(t.current);
  }, [q, region, open]); // eslint-disable-line

  if (!open) return null;
  const paste = async () => {
    setErr(null);
    try {
      let t = '';
      if (Capacitor.isNativePlatform()) { const { Clipboard } = await import('@capacitor/clipboard'); t = (await Clipboard.read()).value ?? ''; }
      else t = await navigator.clipboard.readText();
      t = t.trim();
      if (!t) { setErr('Nothing copied yet. In Google Maps tap Share → Copy link first.'); return; }
      // Google Maps share text can be "Place name\nhttps://maps.app.goo.gl/…": keep just the link
      const link = /(https?:\/\/\S+)/.exec(t)?.[1];
      setQ(link && isGoogleMapsLink(link) ? link : t);
    } catch { setErr('Long-press the search box and choose Paste.'); input.current?.focus(); }
  };
  pasteRef.current = paste;
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q.trim())}`;
  const pick = async (s: Suggestion) => {
    setBusy(true);
    try { const p = await placeDetails(s); onPick(p); onClose(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const icon = (k: SavedPlace['kind'], ic?: string): IconName => (ic ? (ic as IconName) : k === 'home' ? 'home' : k === 'work' ? 'work' : k === 'favourite' ? 'star' : k === 'parking' ? 'parking' : 'clock');
  const ordered = [...saved.filter((p) => p.kind === 'home'), ...saved.filter((p) => p.kind === 'work'), ...saved.filter((p) => p.kind === 'favourite'), ...saved.filter((p) => p.kind === 'recent').sort((a, b) => b.ts - a.ts)].slice(0, 14);

  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col bg-bg slide-down" role="dialog" aria-label={title}>
      <div className="safe-t border-b border-line px-3 pb-3 pt-3">
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <button className="fab press !h-12 !w-12" onClick={onClose} aria-label="Back"><Icon name="close" /></button>
          <div className="relative flex-1">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={20} />
            <input ref={input} className="input !pl-10 text-base" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Place, address, coordinates or Google Maps link" enterKeyHint="search" aria-label="Search destination" />
            {busy && <span className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-muted border-t-accent" />}
          </div>
          <button className="qa press !py-3" onClick={paste} aria-label="Paste a Google Maps link or coordinates">Paste</button>
        </div>
      </div>
      <div className="no-scrollbar mx-auto w-full max-w-xl flex-1 overflow-y-auto px-3 py-2">
        {err && <div className="m-2 rounded-xl bg-red-950/60 p-3 text-sm text-red-300">{err}</div>}
        {list.map((s, i) => (
          <div key={s.placeId} className="rise flex items-center" style={{ animationDelay: `${i * 30}ms` }}>
            <button className="press flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-3 text-left active:bg-panel2" onClick={() => pick(s)}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-panel2 text-muted"><Icon name="pin" size={20} /></span>
              <span className="min-w-0"><span className="block truncate font-semibold">{s.main}</span><span className="block truncate text-xs text-muted">{s.secondary}</span></span>
            </button>
            {onSaveFav && <button className="press grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted active:text-accent" aria-label={`Save ${s.main} as favourite`} onClick={async () => { try { onSaveFav(await placeDetails(s)); } catch (e: any) { setErr(e.message); } }}><Icon name="star" size={20} /></button>}
          </div>
        ))}
        {busy && isGoogleMapsLink(q) && (
          <div className="rise m-2 flex items-center gap-3 rounded-2xl bg-panel2 p-4 text-sm"><span className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-accent" />Reading the place from Google Maps…</div>
        )}
        {searched && !busy && list.length === 0 && q.trim().length >= 3 && !isGoogleMapsLink(q) && (
          <div className="rise m-2 space-y-3 rounded-2xl border border-line bg-panel2 p-4 text-sm">
            <div className="font-bold">“{q.trim()}” isn’t on the free map yet</div>
            <p className="text-muted">Many small shops are only on Google Maps. Get its location there, then come back:</p>
            <ol className="list-decimal space-y-1 pl-5 text-muted">
              <li>Tap <b>Find in Google Maps</b>.</li>
              <li>Open the place, tap <b>Share → Copy link</b> (or long-press the pin and copy the coordinates).</li>
              <li>Come back and tap <b>Paste</b>. Gen3 Connect routes you there on motorcycle roads.</li>
            </ol>
            <div className="flex gap-2">
              <a className="btn btn-primary press flex-1" href={gmaps} target="_blank" rel="noreferrer">Find in Google Maps</a>
              <button className="btn press flex-1" onClick={paste}>Paste</button>
            </div>
          </div>
        )}
        {q.trim().length < 3 && (
          <>
            <div className="label px-2 pb-1 pt-3">Saved & recent</div>
            {ordered.length === 0 && <div className="px-2 py-6 text-center text-sm text-muted">Places you visit will show up here. Set Home and Work on the Places tab.</div>}
            {ordered.map((p, i) => (
              <button key={p.id} className="press rise flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left active:bg-panel2" style={{ animationDelay: `${i * 25}ms` }} onClick={() => { onPick(p); onClose(); }}>
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${p.kind === 'recent' ? 'bg-panel2 text-muted' : 'bg-accent/15 text-accent'}`}><Icon name={icon(p.kind, p.icon)} size={20} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.kind === 'home' ? 'Home' : p.kind === 'work' ? 'Work' : favName(p)}</span><span className="block truncate text-xs text-muted">{p.kind === 'home' || p.kind === 'work' || p.label ? p.name + ' · ' : ''}{p.address}</span></span>
                {bias && <span className="shrink-0 text-xs text-muted">{formatDistance(haversine(bias, p.location))}</span>}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  , document.body);
}
