import { useEffect, useRef, useState } from 'react';
import { useNav } from '../state/nav';
import { countTiles, deletePack, downloadPack, estimateMB, listPacks, countryTiles, COUNTRY_LEVELS, type BBox, type Pack, type Progress } from '../lib/maps/offline';
import { roadsInfo, roadsSize, downloadRoads, deleteRoads, type RoadsInfo } from '../lib/offline/roads';
import { useConnectivity } from '../lib/native/connectivity';
import { AreaPicker } from './AreaPicker';
import { getRenderer, setRenderer } from '../lib/maps/tileProtocol';
import { engine } from '../lib/maps/engine';
import { Icon } from './Icon';
import { useSettings } from '../state/settings';
import { useIsDark } from '../lib/theme';

/** Download the map (and the road network for offline routes) for riding without mobile data. Mockup 5. */
export function OfflineMaps() {
  const pos = useNav((s) => s.position);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [where, setWhere] = useState<'country' | 'area'>('country');
  const [level, setLevel] = useState<12 | 13 | 14>(14);
  const [area, setArea] = useState<BBox | null>(null);
  const [picking, setPicking] = useState(false);
  const t0 = useRef(0);
  const [prog, setProg] = useState<Progress | null>(null);
  const [roadsProg, setRoadsProg] = useState<{ done: number; total: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [roads, setRoads] = useState<RoadsInfo | null>(roadsInfo);
  const [roadsMB, setRoadsMB] = useState(38);
  const abort = useRef<AbortController | null>(null);
  const refresh = () => listPacks().then((p) => setPacks(p.sort((a, b) => b.createdAt - a.createdAt)));
  useEffect(() => { refresh(); void roadsSize().then((b) => setRoadsMB(Math.round(b / 1048576))); }, []);
  const isDark = useIsDark();
  const link = useConnectivity((c) => c.link);

  const country = where === 'country';
  const levelMB = (z: number) => estimateMB(countryTiles(z));
  const tiles = country ? countryTiles(level) : area ? countTiles(area, 6, 14) : 0;
  const mapMB = estimateMB(tiles);
  const totalMB = mapMB + (roads ? 0 : roadsMB);

  const st = useSettings();
  const wifiOnly = st.offlineWifiOnly === true;
  const busy = !!prog || !!roadsProg;

  const start = async () => {
    if (!country && !area) { setPicking(true); return; }
    if (wifiOnly && link === 'cellular') { setMsg('You are on mobile data. Connect to Wi-Fi, or choose "Wi-Fi or mobile data".'); return; }
    if (getRenderer() !== 'vector') setRenderer('vector'); // offline maps need the 3D map
    abort.current = new AbortController();
    setMsg(''); setProg({ done: 0, total: tiles, bytes: 0, failed: 0 }); t0.current = Date.now();
    let ok = true;
    try {
      const lv = COUNTRY_LEVELS.find((l) => l.maxZoom === level)!;
      const c = area ? { lat: (area.n + area.s) / 2, lng: (area.w + area.e) / 2 } : { lat: 7.87, lng: 80.77 };
      const name = country ? `Sri Lanka · ${lv.label}` : `Chosen area · ${Math.round((area!.e - area!.w) * 111)} km`;
      const p = await downloadPack({ name, center: c, radiusKm: 0, maxZoom: country ? level : 14, country, bbox: area ?? undefined }, setProg, abort.current.signal);
      ok = p.complete;
    } catch (e: any) {
      setMsg(e?.name === 'AbortError' ? 'Download stopped. Start again to carry on.' : `Download failed: ${e?.message ?? e}`);
      setProg(null); refresh(); return;
    }
    setProg(null); refresh();
    if (!roadsInfo()) {
      setRoadsProg({ done: 0, total: roadsMB * 1048576 });
      try { setRoads(await downloadRoads((d, t) => setRoadsProg({ done: d, total: t || roadsMB * 1048576 }))); }
      catch (e: any) { setMsg(`Map saved, but offline routes failed: ${e?.message ?? e}. Tap Download again.`); setRoadsProg(null); return; }
      setRoadsProg(null);
    }
    setMsg(ok ? 'Saved. The map and routes now work without mobile data.' : 'Saved with some gaps (weak signal). Download again to fill them in.');
  };

  const usedMB = packs.reduce((a, p) => a + p.bytes, 0) / 1048576 + (roads ? roads.bytes / 1048576 : 0);
  const ago = (t: number) => { const d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };

  return (
    <div className="space-y-2.5">
      <div className="om-card">
        <div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold">Use offline maps</div><div className="text-[11.5px] text-muted">Map <b>and routes</b> work with no signal</div></div>
        <button className={`tog press ${st.useOffline !== false ? 'on' : ''}`} role="switch" aria-checked={st.useOffline !== false} aria-label="Use offline maps" onClick={() => st.set('useOffline', st.useOffline === false)} />
      </div>
      <div className="om-card !block">
        <div className="mb-2 text-[14.5px] font-semibold">Download using</div>
        <div className="om-seg">
          <button className={`press ${wifiOnly ? 'on' : ''}`} onClick={() => st.set('offlineWifiOnly', true)}>Wi-Fi only</button>
          <button className={`press ${!wifiOnly ? 'on' : ''}`} onClick={() => st.set('offlineWifiOnly', false)}>Wi-Fi or mobile data</button>
        </div>
        {!wifiOnly && totalMB > 0 && <div className="mt-2 text-[11.5px] text-amber-600">Uses mobile data: {country ? `Full Sri Lanka ≈ ${mapMB} MB` : `this area ≈ ${mapMB} MB`}{roads ? '' : ` + ${roadsMB} MB routes`}</div>}
      </div>
      {engine() !== 'osm' && <p className="px-1 text-xs text-amber-500">Offline maps work on the Free (OpenStreetMap) map.</p>}

      <div className="bp-sec !px-1.5 !pb-1 !pt-2">WHAT TO DOWNLOAD</div>
      <button className={`om-opt press ${country ? 'on' : ''}`} onClick={() => setWhere('country')} disabled={busy}>
        <span className="om-radio" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-bold">All of Sri Lanka</span>
          <span className="block text-[12px] text-muted">Whole island, plus offline routes</span>
          <span className="om-lvl">{COUNTRY_LEVELS.map((l) => <button key={l.maxZoom} className={`press ${level === l.maxZoom ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); setWhere('country'); setLevel(l.maxZoom); }}>{l.label}<br />{levelMB(l.maxZoom)} MB</button>)}</span>
        </span>
      </button>
      <button className={`om-opt press !items-center ${!country ? 'on' : ''}`} onClick={() => { setWhere('area'); setPicking(true); }} disabled={busy}>
        <span className="om-radio !mt-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-bold">Choose an area</span>
          <span className="block text-[12px] text-muted">{area && !country ? `Chosen · about ${mapMB} MB · tap to change` : 'Drag a box on the map · smaller download'}</span>
        </span>
        <svg width="40" height="48" viewBox="0 0 48 56" aria-hidden="true"><path d="M20 4c6 0 12 6 16 14s6 20 2 28-14 8-20 4S8 36 8 26 12 4 20 4z" fill="var(--panel2)" /><rect x="14" y="30" width="18" height="16" rx="3" fill="rgba(255,106,0,.2)" stroke="var(--accent)" strokeWidth="2" /></svg>
      </button>

      {prog || roadsProg ? (
        <div className="om-card !block space-y-2">
          {prog ? <>
            <div className="speedbar"><span className="fill" style={{ transform: `scaleX(${prog.total ? prog.done / prog.total : 0})` }} /></div>
            <div className="flex items-center justify-between text-xs"><span>Map · {Math.floor((prog.done / Math.max(1, prog.total)) * 100)}% · {(prog.bytes / 1048576).toFixed(1)} MB{eta(prog, t0.current)}{prog.failed ? ` · ${prog.failed} retry later` : ''}</span>
              <button className="qa press !py-1" onClick={() => abort.current?.abort()}>Stop</button></div>
          </> : roadsProg && <>
            <div className="speedbar"><span className="fill" style={{ transform: `scaleX(${roadsProg.total ? roadsProg.done / roadsProg.total : 0})` }} /></div>
            <div className="text-xs">Offline routes · {(roadsProg.done / 1048576).toFixed(1)} of {(roadsProg.total / 1048576).toFixed(0)} MB</div>
          </>}
        </div>
      ) : (
        <button className="start-big press !mt-3 !min-h-[50px] !text-[15px]" disabled={engine() !== 'osm' || (!country && !area)} onClick={start}><Icon name="download" size={18} /> Download · {totalMB} MB</button>
      )}
      {msg && <div className="px-1 text-xs text-accent">{msg}</div>}

      {(packs.length > 0 || roads) && <div className="bp-sec !px-1.5 !pb-1 !pt-3">ON THIS PHONE</div>}
      {(packs.length > 0 || roads) && (
        <div className="pm-group !mt-0">
          {packs.map((p) => (
            <div key={p.id} className="pm-row !cursor-default !py-3">
              <Icon name="map" size={19} className="text-muted" />
              <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-semibold">{p.name}</div><div className="text-[11px] text-muted">{(p.bytes / 1048576).toFixed(0)} MB · {ago(p.createdAt)}{p.complete ? '' : ' · some gaps'}</div></div>
              <button className="press text-xs font-semibold text-red-500" onClick={async () => { if (confirm(`Delete offline map “${p.name}”?`)) { await deletePack(p.id); refresh(); } }} aria-label={`Delete ${p.name}`}>Delete</button>
            </div>
          ))}
          {roads && (
            <div className="pm-row !cursor-default !py-3">
              <Icon name="route" size={19} className="text-muted" />
              <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-semibold">Sri Lanka · Offline routes</div><div className="text-[11px] text-muted">{(roads.bytes / 1048576).toFixed(0)} MB · {ago(roads.at)}</div></div>
              <button className="press text-xs font-semibold text-red-500" onClick={async () => { if (confirm('Delete offline routes? Routes will need data again.')) { await deleteRoads(); setRoads(null); } }} aria-label="Delete offline routes">Delete</button>
            </div>
          )}
        </div>
      )}
      <div className="pt-1 text-center text-[11px] text-muted">Using {usedMB.toFixed(0)} MB on this phone</div>

      {picking && <AreaPicker center={pos ?? { lat: 6.0535, lng: 80.221 }} dark={isDark} onClose={() => { setPicking(false); if (!area) setWhere('country'); }} onPick={(b) => { setArea(b); setWhere('area'); setPicking(false); }} />}
    </div>
  );
}

function eta(p: Progress, t0: number) {
  if (p.done < 30 || !t0) return '';
  const left = ((Date.now() - t0) / p.done) * (p.total - p.done) / 1000;
  return left > 90 ? ` · ~${Math.round(left / 60)} min left` : left > 5 ? ` · ~${Math.round(left)} s left` : '';
}
