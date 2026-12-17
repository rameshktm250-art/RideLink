import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useKtm, refreshKtm, lkr, updatedLabel, type KtmBike, type KtmDealer } from '../lib/ktm/data';
import { useNav } from '../state/nav';
import { haversine } from '../lib/geo';
import { Icon } from '../components/Icon';

type Seg = 'riders' | 'bikes' | 'dealers';
const SEGS: { k: Seg; label: string }[] = [{ k: 'riders', label: 'Riders' }, { k: 'bikes', label: 'Bikes' }, { k: 'dealers', label: 'Dealers' }];

/** Drawn bike, shown until (or if) the real DPMC photo cannot load */
export function BikeArt({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 360 200" className={className} style={style} aria-hidden>
      {[78, 282].map((x) => <g key={x}><circle cx={x} cy="142" r="50" fill="none" stroke="#111" strokeWidth="16" /><circle cx={x} cy="142" r="30" fill="none" stroke="#ff6a00" strokeWidth="5" strokeDasharray="10 9" /><circle cx={x} cy="142" r="9" fill="#888" /></g>)}
      <path d="M78 142 L150 118 L196 124" stroke="#777" strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M282 142 L256 70" stroke="#c9c9c9" strokeWidth="9" strokeLinecap="round" />
      <path d="M142 70 L206 66 L188 124 L150 118 Z" fill="none" stroke="#ff6a00" strokeWidth="5" strokeLinejoin="round" />
      <rect x="152" y="92" width="44" height="34" rx="6" fill="#2b2b2b" />
      <path d="M150 64 L176 42 L232 40 L262 62 L236 80 L176 82 Z" fill="#ff6a00" /><path d="M176 42 L232 40 L244 52 L184 56 Z" fill="#ff9a4d" />
      <path d="M80 62 L150 58 L156 70 L92 76 Z" fill="#1d1d1d" /><path d="M40 58 L86 60 L92 76 L56 76 Z" fill="#ff6a00" />
      <path d="M258 46 L284 40 L292 64 L270 70 Z" fill="#222" />
    </svg>
  );
}

/** The real DPMC photo of the model; the drawing stays only if the photo cannot load (no internet) */
export function BikePhoto({ bike, className, style }: { bike: KtmBike; className?: string; style?: React.CSSProperties }) {
  const [ok, setOk] = useState<boolean | null>(null);
  return (
    <>
      {ok !== true && <BikeArt className={className} style={style} />}
      <img src={bike.image} alt={`KTM ${bike.name}`} className={className} style={{ ...style, objectFit: 'contain', display: ok === true ? undefined : 'none' }}
        onLoad={() => setOk(true)} onError={() => setOk(false)} loading="lazy" />
    </>
  );
}

export default function Ktm() {
  const [seg, setSeg] = useState<Seg>(() => (sessionStorage.getItem('rl.ktmSeg') as Seg) || 'bikes');
  useEffect(() => { sessionStorage.setItem('rl.ktmSeg', seg); }, [seg]);
  useEffect(() => { void refreshKtm(); }, []);
  const idx = SEGS.findIndex((s) => s.k === seg);
  return (
    <div className="kpage">
      <div className="ktop"><h1>KTM <b>Lanka</b></h1></div>
      <div className="kseg" role="tablist">
        <span className="kseg-glow" style={{ transform: `translateX(${idx * 100}%)` }} />
        {SEGS.map((s) => <button key={s.k} role="tab" aria-selected={seg === s.k} className={seg === s.k ? 'on' : ''} onClick={() => setSeg(s.k)}>{s.label}</button>)}
      </div>
      <div key={seg} className="kfade">
        {seg === 'riders' && <Riders />}
        {seg === 'bikes' && <Bikes />}
        {seg === 'dealers' && <Dealers />}
      </div>
    </div>
  );
}

function Riders() {
  return (
    <div className="space-y-3">
      <div className="kcard kride">
        <div className="kdate"><b>{new Date().getDate()}</b><span>{new Date().toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase()}</span></div>
        <div className="min-w-0 flex-1"><b>Group rides</b><span>Plan a ride and other KTM riders can join</span></div>
        <span className="kgo dim"><Icon name="plus" size={17} /></span>
      </div>
      <div className="kcard kempty">
        <div className="kempty-ic"><Icon name="user" size={26} /></div>
        <b>Riders community is almost here</b>
        <span>Photo posts, likes, comments, group rides and a bike badge on every profile. It goes live as soon as the community server (Firebase) is switched on.</span>
      </div>
    </div>
  );
}

function Bikes() {
  const { data } = useKtm();
  const go = useNavigate();
  return (
    <div>
      <div className="kfresh">● DPMC prices · {updatedLabel(data.updated)}</div>
      {data.bikes.map((b, i) => (
        <button key={b.id} className={`khero press ${i === 0 ? 'big' : ''}`} onClick={() => go(`/ktm/bike/${b.id}`)} style={{ animationDelay: `${i * 50}ms` }}>
          <div className="kh-cat">{b.cat.toUpperCase()} · {b.cc} cc{b.gen ? ` · ${b.gen.toUpperCase()}` : ''}</div>
          <div className="kh-name">{b.name.toUpperCase()}</div>
          <div className="kh-price">{lkr(b.price)}</div>
          <BikePhoto bike={b} className="kh-img" />
        </button>
      ))}
    </div>
  );
}

export function KtmBike() {
  const { id } = useParams();
  const { data } = useKtm();
  const go = useNavigate();
  const pos = useNav((n) => n.position);
  useEffect(() => { void refreshKtm(); }, []);
  const b = data.bikes.find((x) => x.id === id);
  const near = useMemo(() => nearest(data.dealers.filter((d) => d.tags.some((t) => t === 'Sales' || t === 'Showroom')), pos)[0], [data, pos]);
  if (!b) return <div className="kpage"><button className="kback press" onClick={() => go('/ktm')}><Icon name="close" size={18} /></button><p className="mt-20 text-center text-muted">This model is no longer listed by DPMC.</p></div>;
  const num = (b.name.match(/\d+/) ?? [''])[0];
  const date = new Date(`${data.updated}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return (
    <div className="kdet">
      <button className="kback press" onClick={() => go(-1)} aria-label="Back"><svg width="18" height="18" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <div className="kd-num">{num}</div>
      <BikePhoto bike={b} className="kd-img" />
      <div className="kd-panel">
        <div className="flex items-start justify-between gap-3">
          <div><span className="kd-cat">KTM · {b.cat}</span><h2>{b.name}</h2></div>
          <div className="text-right"><b className="kd-price">{lkr(b.price)}</b><span className="kd-src">● DPMC · {date}</span></div>
        </div>
        <div className="kd-specs">
          <div><b>{b.cc}</b><span>cc</span></div><div><b>{b.ps}</b><span>PS</span></div><div><b>{b.nm}</b><span>Nm</span></div><div><b>{b.dash.split(' ')[0]}</b><span>{b.dash.split(' ')[1] ?? 'dash'}</span></div>
        </div>
        <div className="kd-feat">{b.features.map((f) => <span key={f}>{f}</span>)}</div>
        {near && <div className="kcard kdeal"><div className="kic">🏬</div><div className="min-w-0 flex-1"><b>{near.d.name}</b><span>{near.km != null ? `${near.km.toFixed(near.km < 10 ? 1 : 0)} km · ` : ''}{near.d.address}</span></div></div>}
        <div className="kd-btns">
          <a className="kbtn press" href={`tel:${near?.d.phone ?? '0114700600'}`}><Icon name="phone" size={16} /> Call dealer</a>
          <a className="kbtn acc press" href={`https://wa.me/94${(near?.d.phone ?? '0114700600').replace(/^0/, '')}?text=${encodeURIComponent(`Hi, I'd like a test ride / quotation for the KTM ${b.name}.`)}`}>Test ride / Quote</a>
        </div>
      </div>
    </div>
  );
}

function nearest(list: KtmDealer[], pos: { lat: number; lng: number } | null) {
  return list.map((d) => ({ d, km: pos ? haversine(pos, d) / 1000 : null as number | null }))
    .sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
}

const TAG: Record<string, string> = { Service: 't2', Parts: 't3', Sales: 't1', Showroom: 't1' };
const PIN: Record<string, string> = { Service: '#3b82f6', Parts: '#a855f7', Sales: '#ff6a00', Showroom: '#ff6a00' };

function Dealers() {
  const { data } = useKtm();
  const pos = useNav((n) => n.position);
  const go = useNavigate();
  const [f, setF] = useState<'All' | 'Sales' | 'Service' | 'Parts'>('All');
  const list = nearest(data.dealers.filter((d) => f === 'All' || d.tags.includes(f) || (f === 'Sales' && d.tags.includes('Showroom'))), pos);
  const ride = (d: KtmDealer) => { void useNav.getState().plan({ id: `ktm-${d.id}`, name: d.name, address: d.address, location: { lat: d.lat, lng: d.lng } }); go('/'); };
  return (
    <div>
      <div className="kchips">{(['All', 'Sales', 'Service', 'Parts'] as const).map((k) => <button key={k} className={`press ${f === k ? 'on' : ''}`} onClick={() => setF(k)}>{k}</button>)}</div>
      <DealerMap list={list.slice(0, 6).map((x) => x.d)} pos={pos} />
      {list.map(({ d, km }, i) => (
        <div key={d.id} className="kcard kdeal" style={{ animationDelay: `${i * 35}ms` }}>
          <div className="kic">{d.tags.includes('Service') ? '🔧' : '🏬'}</div>
          <div className="min-w-0 flex-1">
            <b>{d.name}</b><span>{d.address}</span>
            <div className="ktags">{d.tags.map((t) => <em key={t} className={TAG[t] ?? 't1'}>{t}</em>)}</div>
          </div>
          {km != null && <div className="kkm">{km < 10 ? km.toFixed(1) : Math.round(km)} km</div>}
          <div className="flex flex-col gap-1.5">
            <button className={`kgo press ${i === 0 ? '' : 'dim'}`} onClick={() => ride(d)} aria-label={`Ride to ${d.name}`}><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z" /></svg></button>
            <a className="kgo dim press" href={`tel:${d.phone}`} aria-label={`Call ${d.name}`}><Icon name="phone" size={15} /></a>
          </div>
        </div>
      ))}
      <p className="mt-2 text-center text-[11px] text-muted">From DPMC's KTM network list. Check opening hours by phone.</p>
    </div>
  );
}

function DealerMap({ list, pos }: { list: KtmDealer[]; pos: { lat: number; lng: number } | null }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: false, attributionControl: false, dragging: true, scrollWheelZoom: false });
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom: 18 }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    list.forEach((d) => {
      const c = PIN[d.tags.find((t) => t === 'Sales' || t === 'Showroom') ?? d.tags[0]] ?? '#ff6a00';
      L.marker([d.lat, d.lng], { icon: L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 26], html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${c};box-shadow:0 0 12px ${c}"></div>` }) }).addTo(g);
      pts.push([d.lat, d.lng]);
    });
    if (pos) {
      L.marker([pos.lat, pos.lng], { icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div style="width:18px;height:18px;border-radius:50%;background:#fff;border:4px solid #ff6a00;box-shadow:0 0 0 7px rgba(255,106,0,.22)"></div>' }) }).addTo(g);
      pts.unshift([pos.lat, pos.lng]);
    }
    if (pts.length) m.fitBounds(L.latLngBounds(pts.slice(0, pos ? 3 : 4)), { padding: [26, 26], maxZoom: 13 });
    else m.setView([7.2, 80.4], 7);
  }, [list, pos]);
  return <div ref={el} className="kmap" />;
}
