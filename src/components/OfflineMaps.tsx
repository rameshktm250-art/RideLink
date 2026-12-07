import { useEffect, useRef, useState } from 'react';
import { useNav } from '../state/nav';
import { bboxAround, countTiles, deletePack, downloadPack, estimateMB, listPacks, countryTiles, COUNTRY_LEVELS, type Pack, type Progress } from '../lib/maps/offline';
import { getRenderer, setRenderer } from '../lib/maps/tileProtocol';
import { engine } from '../lib/maps/engine';
import { Icon } from './Icon';
import { useSettings } from '../state/settings';

const RADII = [5, 10, 25, 50];

/** Download the map around you (or your destination) for riding without mobile data. */
export function OfflineMaps() {
  const pos = useNav((s) => s.position);
  const dest = useNav((s) => s.destination);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [radius, setRadius] = useState(10);
  const [where, setWhere] = useState<'country' | 'me' | 'dest'>('country');
  const [level, setLevel] = useState<12 | 13 | 14>(13);
  const t0 = useRef(0);
  const [prog, setProg] = useState<Progress | null>(null);
  const [msg, setMsg] = useState('');
  const abort = useRef<AbortController | null>(null);
  const refresh = () => listPacks().then((p) => setPacks(p.sort((a, b) => b.createdAt - a.createdAt)));
  useEffect(() => { refresh(); }, []);

  const country = where === 'country';
  const center = country ? { lat: 7.87, lng: 80.77 } : where === 'dest' && dest ? dest.location : pos;
  const tiles = country ? countryTiles(level) : center ? countTiles(bboxAround(center, radius), 6, 14) : 0;
  const mb = estimateMB(tiles);

  const start = async () => {
    if (!center) { setMsg('Waiting for your location…'); return; }
    if (getRenderer() !== 'vector') setRenderer('vector'); // offline maps need the 3D map
    abort.current = new AbortController();
    setMsg(''); setProg({ done: 0, total: tiles, bytes: 0, failed: 0 }); t0.current = Date.now();
    try {
      const lv = COUNTRY_LEVELS.find((l) => l.maxZoom === level)!;
      const name = country ? `Sri Lanka · ${lv.label}` : where === 'dest' && dest ? `${dest.name} · ${radius} km` : `Around me · ${radius} km`;
      const p = await downloadPack({ name, center, radiusKm: radius, maxZoom: country ? level : 14, country }, setProg, abort.current.signal);
      setMsg(p.complete ? 'Saved. This area now works without mobile data.' : 'Saved with some gaps (weak signal). Download again to fill them in.');
    } catch (e: any) {
      setMsg(e?.name === 'AbortError' ? 'Download stopped. Start again to resume.' : `Download failed: ${e?.message ?? e}`);
    } finally { setProg(null); refresh(); }
  };

  const st = useSettings();
  const [chooser, setChooser] = useState(false);
  const usedMB = packs.reduce((a, p) => a + p.bytes, 0) / 1048576;
  const ago = (t: number) => { const d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? 'updated today' : d === 1 ? 'updated yesterday' : `updated ${d} days ago`; };
  const go = () => {
    const c = (navigator as any).connection;
    if (st.offlineWifiOnly && c && c.type && c.type !== 'wifi') { setMsg('Connect to Wi-Fi to download, or turn off "Only download on Wi-Fi".'); return; }
    setChooser(false); void start();
  };

  return (
    <div className="space-y-2.5">
      <div className="om-card">
        <div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold">Use offline maps</div><div className="text-[11.5px] text-muted">Map works with no signal. Off = always load online.</div></div>
        <button className={`tog press ${st.useOffline !== false ? 'on' : ''}`} role="switch" aria-checked={st.useOffline !== false} aria-label="Use offline maps" onClick={() => st.set('useOffline', st.useOffline === false)} />
      </div>
      <div className="om-card">
        <div className="min-w-0 flex-1 text-[14.5px] font-semibold">Only download on Wi-Fi</div>
        <button className={`tog press ${st.offlineWifiOnly !== false ? 'on' : ''}`} role="switch" aria-checked={st.offlineWifiOnly !== false} aria-label="Only download on Wi-Fi" onClick={() => st.set('offlineWifiOnly', st.offlineWifiOnly === false)} />
      </div>
      {engine() !== 'osm' && <p className="px-1 text-xs text-amber-400">Offline maps work on the Free (OpenStreetMap) map.</p>}
      {packs.length > 0 && <div className="bp-sec !px-1.5 !pb-1">DOWNLOADED</div>}
      {packs.length > 0 && (
        <div className="pm-group !mt-0">
          {packs.map((p) => (
            <div key={p.id} className="pm-row !cursor-default">
              <Icon name="map" size={19} className="text-muted" />
              <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-semibold">{p.name}</div><div className="text-[11px] text-muted">{(p.bytes / 1048576).toFixed(0)} MB · {ago(p.createdAt)}{p.complete ? '' : ' · some gaps'}</div></div>
              <button className="press text-xs font-semibold text-red-500" onClick={async () => { if (confirm(`Delete offline map “${p.name}”?`)) { await deletePack(p.id); refresh(); } }} aria-label={`Delete ${p.name}`}>Delete</button>
            </div>
          ))}
        </div>
      )}
      {prog ? (
        <div className="om-card !block space-y-2">
          <div className="speedbar"><span className="fill" style={{ transform: `scaleX(${prog.total ? prog.done / prog.total : 0})` }} /></div>
          <div className="flex items-center justify-between text-xs"><span>{Math.floor((prog.done / Math.max(1, prog.total)) * 100)}% · {(prog.bytes / 1048576).toFixed(1)} MB{eta(prog, t0.current)}{prog.failed ? ` · ${prog.failed} retry later` : ''}</span>
            <button className="qa press !py-1" onClick={() => abort.current?.abort()}>Stop</button></div>
        </div>
      ) : (
        <button className="start-big press !mt-3 !min-h-[50px] !text-[15px]" disabled={engine() !== 'osm'} onClick={() => setChooser(true)}><Icon name="download" size={18} /> Download this area</button>
      )}
      {msg && <div className="px-1 text-xs text-accent">{msg}</div>}
      <div className="pt-1 text-center text-[11px] text-muted">Using {usedMB.toFixed(0)} MB on this phone</div>

      {chooser && (
        <div className="bp-wrap" onClick={() => setChooser(false)}>
          <div className="bp-sheet sheet-up px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Choose area">
            <div className="grab-bar" />
            <div className="pb-3 pt-1 text-[16px] font-bold">Download which area?</div>
            <div className="seg">
              <button className={`press ${country ? 'on' : ''}`} onClick={() => setWhere('country')}>All Sri Lanka</button>
              <button className={`press ${where === 'me' ? 'on' : ''}`} onClick={() => setWhere('me')}>Around me</button>
              <button className={`press ${where === 'dest' ? 'on' : ''}`} disabled={!dest} onClick={() => setWhere('dest')}>Destination</button>
            </div>
            <div className="mt-2 seg">
              {country ? COUNTRY_LEVELS.map((l) => <button key={l.maxZoom} className={`press ${level === l.maxZoom ? 'on' : ''}`} onClick={() => setLevel(l.maxZoom)}>{l.label}</button>)
                : RADII.map((r) => <button key={r} className={`press ${radius === r ? 'on' : ''}`} onClick={() => setRadius(r)}>{r} km</button>)}
            </div>
            <div className="py-3 text-xs text-muted">{center ? `About ${mb} MB. Keep Gen3 Connect open; if it stops, tap Download again and it carries on.` : 'Waiting for your location…'}</div>
            <button className="start-big press !min-h-[50px] !text-[15px]" disabled={!center} onClick={go}><Icon name="download" size={18} /> Download · {mb} MB</button>
          </div>
        </div>
      )}
    </div>
  );
}

function eta(p: Progress, t0: number) {
  if (p.done < 30 || !t0) return '';
  const left = ((Date.now() - t0) / p.done) * (p.total - p.done) / 1000;
  return left > 90 ? ` · ~${Math.round(left / 60)} min left` : left > 5 ? ` · ~${Math.round(left)} s left` : '';
}
