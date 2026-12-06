import { useEffect, useRef, useState } from 'react';
import { useNav } from '../state/nav';
import { bboxAround, countTiles, deletePack, downloadPack, estimateMB, listPacks, countryTiles, COUNTRY_LEVELS, type Pack, type Progress } from '../lib/maps/offline';
import { getRenderer, setRenderer } from '../lib/maps/tileProtocol';
import { engine } from '../lib/maps/engine';
import { Icon } from './Icon';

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

  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-center gap-2"><Icon name="layers" size={18} className="text-accent" /><div className="label">Offline maps</div></div>
      <p className="text-xs text-muted">Download an area so the map shows with no mobile data. Routes and search still need data: plan your route before you lose signal, and turn-by-turn keeps working on the saved map.</p>
      {engine() !== 'osm' && <p className="text-xs text-amber-400">Offline maps work with the OpenStreetMap engine.</p>}
      <div className="grid grid-cols-3 gap-2">
        <button className={`qa press justify-center ${country ? '!bg-accent !text-black' : ''}`} onClick={() => setWhere('country')}>All Sri Lanka</button>
        <button className={`qa press justify-center ${where === 'me' ? '!bg-accent !text-black' : ''}`} onClick={() => setWhere('me')}>Around me</button>
        <button className={`qa press justify-center ${where === 'dest' ? '!bg-accent !text-black' : ''}`} disabled={!dest} onClick={() => setWhere('dest')}>Destination</button>
      </div>
      {country ? (
        <div className="grid grid-cols-3 gap-2">
          {COUNTRY_LEVELS.map((l) => (
            <button key={l.maxZoom} className={`rounded-lg border p-2 text-left ${level === l.maxZoom ? 'border-accent bg-accent/10' : 'border-line'}`} onClick={() => setLevel(l.maxZoom)}>
              <div className="text-xs font-extrabold uppercase">{l.label}</div>
              <div className="text-[10px] text-muted">{l.hint}</div>
              <div className="mt-1 text-xs font-bold text-accent">≈ {estimateMB(countryTiles(l.maxZoom))} MB</div>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {RADII.map((r) => <button key={r} className={`qa press justify-center ${radius === r ? '!bg-accent !text-black' : ''}`} onClick={() => setRadius(r)}>{r} km</button>)}
        </div>
      )}
      <div className="text-xs text-muted">{center ? `${tiles.toLocaleString()} map tiles, about ${mb} MB (real size shows while downloading). ${country || radius >= 25 ? 'Use Wi-Fi and keep RideLink open on screen; if it stops, tap Download again and it carries on where it left off.' : ''}` : 'Waiting for your location…'}</div>
      {prog ? (
        <div className="space-y-2">
          <div className="speedbar"><span className="fill" style={{ transform: `scaleX(${prog.total ? prog.done / prog.total : 0})` }} /></div>
          <div className="flex items-center justify-between text-xs"><span>{Math.floor((prog.done / Math.max(1, prog.total)) * 100)}% · {(prog.bytes / 1048576).toFixed(1)} MB{eta(prog, t0.current)}{prog.failed ? ` · ${prog.failed} retry later` : ''}</span>
            <button className="qa press !py-1" onClick={() => abort.current?.abort()}>Stop</button></div>
        </div>
      ) : (
        <button className="btn btn-primary press w-full" disabled={!center || engine() !== 'osm'} onClick={start}><Icon name="layers" size={18} /> {country ? 'Download Sri Lanka' : 'Download this area'}</button>
      )}
      {msg && <div className="text-xs text-accent">{msg}</div>}
      {packs.map((p) => (
        <div key={p.id} className="flex items-center gap-2 rounded-lg bg-panel2 p-2 text-sm">
          <div className="min-w-0 flex-1"><div className="truncate font-bold">{p.name}</div><div className="text-[11px] text-muted">{(p.bytes / 1048576).toFixed(1)} MB · {new Date(p.createdAt).toLocaleDateString()}{p.complete ? '' : ' · incomplete'}</div></div>
          <button className="fab press !h-9 !w-9" onClick={async () => { if (confirm(`Delete offline map “${p.name}”?`)) { await deletePack(p.id); refresh(); } }} aria-label={`Delete ${p.name}`}><Icon name="trash" size={16} /></button>
        </div>
      ))}
    </section>
  );
}

function eta(p: Progress, t0: number) {
  if (p.done < 30 || !t0) return '';
  const left = ((Date.now() - t0) / p.done) * (p.total - p.done) / 1000;
  return left > 90 ? ` · ~${Math.round(left / 60)} min left` : left > 5 ? ` · ~${Math.round(left)} s left` : '';
}
