import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useKtm, refreshKtm, lkr, updatedLabel, type KtmBike, type KtmDealer } from '../lib/ktm/data';
import { useNav } from '../state/nav';
import { useSettings } from '../state/settings';
import { haversine } from '../lib/geo';
import { Icon } from '../components/Icon';
import { useKtmShops, refreshGoogleShops, mergeShops, score } from '../lib/ktm/google';
import { DragSheet } from '../components/DragSheet';

type Seg = 'about' | 'riders' | 'bikes' | 'dealers';
const SEGS: { k: Seg; label: string }[] = [{ k: 'about', label: 'About' }, { k: 'riders', label: 'Riders' }, { k: 'bikes', label: 'Bikes' }, { k: 'dealers', label: 'Dealers' }];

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

/** The real DPMC photo of the model: our daily copy online, the copy inside the app offline, the drawing as a last resort */
export function BikePhoto({ bike, className, style }: { bike: KtmBike; className?: string; style?: React.CSSProperties }) {
  const srcs = [bike.image, `${import.meta.env.BASE_URL}ktm-photos/${bike.id}.png`];
  const [i, setI] = useState(0);
  const [ok, setOk] = useState(false);
  if (i >= srcs.length) return <BikeArt className={className} style={style} />;
  return (
    <>
      {!ok && <BikeArt className={className} style={{ ...style, opacity: 0.35 }} />}
      <img key={srcs[i]} src={srcs[i]} alt={`KTM ${bike.name}`} className={`${className ?? ''} kphoto ${ok ? 'in' : ''}`} style={{ ...style, objectFit: 'contain', ...(ok ? {} : { position: 'absolute', opacity: 0 }) }}
        onLoad={() => setOk(true)} onError={() => { setOk(false); setI((n) => n + 1); }} decoding="async" />
    </>
  );
}

export default function Ktm() {
  const [seg, setSeg] = useState<Seg>(() => (sessionStorage.getItem('rl.ktmSeg') as Seg) || 'about');
  useEffect(() => { sessionStorage.setItem('rl.ktmSeg', seg); }, [seg]);
  useEffect(() => { void refreshKtm(); }, []);
  const idx = SEGS.findIndex((s) => s.k === seg);
  return (
    <div className="kpage">
      <div className="ktop"><h1>KTM <b>Lanka</b></h1></div>
      <div className="kseg" role="tablist">
        <span className="kseg-glow" style={{ width: `calc((100% - 6px) / ${SEGS.length})`, transform: `translateX(${idx * 100}%)` }} />
        {SEGS.map((s) => <button key={s.k} role="tab" aria-selected={seg === s.k} className={seg === s.k ? 'on' : ''} onClick={() => setSeg(s.k)}>{s.label}</button>)}
      </div>
      <div key={seg} className="kfade">
        {seg === 'about' && <AboutTab />}
        {seg === 'riders' && <Riders />}
        {seg === 'bikes' && <Bikes />}
        {seg === 'dealers' && <Dealers />}
      </div>
    </div>
  );
}

function AboutTab() {
  const go = useNavigate();
  const cards: [string, string, string][] = [
    ['🏍️', 'Built by a rider, for riders', 'Made in Galle by a KTM Duke 250 rider who wanted turn-by-turn arrows on the bike\'s own TFT, free, without a gadget.'],
    ['🧭', 'Why it exists', 'Eyes on the road, not on a phone: arrows on the dash, Sri Lankan roads, offline maps where there is no signal.'],
    ['🤝', 'A home for KTM riders here', 'Bikes and DPMC prices, dealers and service shops, and group rides with other riders.'],
  ];
  return (
    <div>
      <div className="kabout-hero"><b>Gen3 Connect</b><span>Turn-by-turn on your KTM Gen 3 TFT · made in Galle</span></div>
      {cards.map(([e, t, d], i) => (
        <div key={t} className="kcard !items-start" style={{ animationDelay: `${i * 50}ms` }}><div className="kic">{e}</div><div className="min-w-0 flex-1"><b>{t}</b><span className="!whitespace-normal leading-snug">{d}</span></div></div>
      ))}
      <button className="kbtn acc press mt-1 w-full" onClick={() => go('/about')}>Read the full story</button>
      <p className="mt-3 text-center text-[10.5px] leading-relaxed text-muted">Map data © OpenStreetMap contributors · OpenFreeMap · Valhalla · Google Maps. Prices and dealers from DPMC. Independent app, not made by or connected with KTM or DPMC.</p>
    </div>
  );
}

function Riders() {
  const [plan, setPlan] = useState(false);
  return (
    <div className="space-y-3">
      <div className="kcard kride">
        <div className="kdate"><b>{new Date().getDate()}</b><span>{new Date().toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase()}</span></div>
        <div className="min-w-0 flex-1"><b>Group rides</b><span>Plan a ride and other KTM riders can join</span></div>
        <button className="kgo press" onClick={() => setPlan(true)} aria-label="Plan a group ride"><Icon name="plus" size={17} /></button>
      </div>
      <div className="kcard kempty">
        <div className="kempty-ic"><Icon name="user" size={26} /></div>
        <b>Riders community is almost here</b>
        <span>Photo posts, likes, comments and a bike badge on every profile go live when the community server (Firebase) is switched on. Group rides already work: plan one and share it.</span>
      </div>
      <GroupRide open={plan} onClose={() => setPlan(false)} />
    </div>
  );
}

function GroupRide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const [f, setF] = useState({ date: tomorrow, time: '06:00', meet: '', to: '', note: '' });
  if (!open) return null;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const text = () => {
    const d = new Date(`${f.date}T${f.time}`);
    return `🏍️ KTM group ride\n📅 ${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' })}\n📍 Meet at: ${f.meet || '—'}\n🏁 Ride to: ${f.to || '—'}${f.note ? `\n📝 ${f.note}` : ''}\n\nPlanned with Gen3 Connect`;
  };
  const post = async () => {
    const t = text();
    if (navigator.share) { try { await navigator.share({ text: t }); onClose(); return; } catch { /* cancelled */ return; } }
    window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank'); onClose();
  };
  return (
    <DragSheet onClose={onClose} label="Plan a group ride">
        <div className="tsheet-title">Plan a <b>group ride</b></div>
        <label className="as-name"><span>Date</span><input type="date" value={f.date} onChange={set('date')} /></label>
        <label className="as-name !mt-2"><span>Start time</span><input type="time" value={f.time} onChange={set('time')} /></label>
        <label className="as-name !mt-2"><span>Meet at</span><input value={f.meet} onChange={set('meet')} placeholder="Galle Lighthouse" /></label>
        <label className="as-name !mt-2"><span>Ride to</span><input value={f.to} onChange={set('to')} placeholder="Ella" /></label>
        <label className="as-name !mt-2"><span>Note</span><input value={f.note} onChange={set('note')} placeholder="Full tank, rain gear" /></label>
        <button className="gobtn press mt-3 w-full" onClick={post}><Icon name="share" size={17} /> Share ride invite</button>
        <p className="mt-2 text-center text-[11px] text-muted">Sends it to WhatsApp or any app. Posting inside Gen3 Connect comes with the community server.</p>
    </DragSheet>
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

/** Plan a route to a shop; with "Go now" (or the direct-navigation setting) riding starts straight away. */
export function rideTo(d: KtmDealer, now: boolean, go: (to: string) => void) {
  const place = { id: `ktm-${d.id}`, name: d.name, address: d.address, location: { lat: d.lat, lng: d.lng } };
  void useNav.getState().plan(place).then(() => { if (now) { const n = useNav.getState(); if (n.routes.length) n.start(); } });
  go('/');
}
const stars = (r?: number) => (r ? `${'★'.repeat(Math.round(r))}${'☆'.repeat(5 - Math.round(r))} ${r.toFixed(1)}` : '');
const dist = (km: number | null) => (km == null ? '' : km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

export function useShops() {
  const { data } = useKtm();
  const g = useKtmShops();
  const pos = useNav((n) => n.position);
  useEffect(() => { void refreshGoogleShops(pos, data.recommended); }, [!!pos]); // eslint-disable-line
  const all = useMemo(() => {
    const merged = mergeShops(data.dealers, g.shops);
    // recommended shop from DPMC list or Google: flag by name
    for (const r of data.recommended ?? []) for (const d of merged) if (d.name.toLowerCase().includes(r.name.toLowerCase())) { d.recommended = true; d.note = d.note ?? r.note; }
    return merged.map((d) => ({ d, km: pos ? haversine(pos, d) / 1000 : null as number | null }));
  }, [data, g.shops, pos]);
  return { all, status: g.status, pos };
}

function Dealers() {
  const { all, status } = useShops();
  const go = useNavigate();
  const st = useSettings();
  const [q, setQ] = useState('');
  const [prov, setProv] = useState('');
  const [dist_, setDist] = useState('');
  const provinces = [...new Set(all.map((x) => x.d.province).filter(Boolean))].sort() as string[];
  const districts = [...new Set(all.filter((x) => !prov || x.d.province === prov).map((x) => x.d.district).filter(Boolean))].sort() as string[];
  const ql = q.trim().toLowerCase();
  const list = all.filter(({ d }) => (!prov || d.province === prov) && (!dist_ || d.district === dist_) && (!ql || `${d.name} ${d.address} ${d.district ?? ''} ${d.province ?? ''}`.toLowerCase().includes(ql)))
    .sort((a, b) => score(b.d) - score(a.d) || (a.km ?? 0) - (b.km ?? 0));
  const top = list.find((x) => x.d.recommended);
  const rest = list.filter((x) => x !== top);
  const open = (d: KtmDealer) => { useKtmShops.setState({}); sessionStorage.setItem('rl.ktmShop', JSON.stringify(d)); go(`/ktm/shop/${encodeURIComponent(d.id)}`); };
  return (
    <div>
      <label className="ksearch"><Icon name="search" size={18} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search town, district or shop" /></label>
      <div className="ksel">
        <label><span>Province</span><select value={prov} onChange={(e) => { setProv(e.target.value); setDist(''); }}><option value="">All</option>{provinces.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label><span>District</span><select value={dist_} onChange={(e) => setDist(e.target.value)}><option value="">All</option>{districts.map((p) => <option key={p}>{p}</option>)}</select></label>
      </div>
      {top && (
        <div className="krec" onClick={() => open(top.d)} role="button">
          <span className="krec-tag">#1 RECOMMENDED</span>
          <div className="flex items-center gap-3 pt-3">
            <div className="kic">🔧</div>
            <div className="min-w-0 flex-1"><b className="block truncate text-[16px]">{top.d.name}</b><span className="block truncate text-[11.5px] text-[#cfd0d6]">{top.d.note ?? top.d.tags.join(' · ')}</span>{top.d.rating && <span className="kstar">{stars(top.d.rating)}{top.d.reviews ? ` · ${top.d.reviews}` : ''}</span>}</div>
            {top.km != null && <span className="kkm">{dist(top.km)}</span>}
          </div>
          <div className="mt-2.5 flex gap-2" onClick={(e) => e.stopPropagation()}>
            {top.d.phone ? <a className="kbtn press !h-10 !text-[13px]" href={`tel:${top.d.phone}`}><Icon name="phone" size={15} />Call</a> : <span className="kbtn !h-10 !text-[12px] opacity-60">No phone listed</span>}
            <button className="kbtn acc press !h-10 !text-[13px]" onClick={() => rideTo(top.d, true, go)}><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z" /></svg>Go now</button>
          </div>
        </div>
      )}
      {rest.map(({ d, km }, i) => (
        <div key={d.id} className="kcard kdeal press" onClick={() => open(d)} role="button" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
          <span className="krank">#{i + (top ? 2 : 1)}</span>
          <div className="min-w-0 flex-1">
            <b>{d.name}</b><span>{[d.district, d.address].filter(Boolean).join(' · ')}</span>
            <div className="ktags">{d.rating ? <em className="kstar !p-0">{stars(d.rating)}</em> : null}{d.tags.map((t) => <em key={t} className={TAG[t] ?? 't1'}>{t}</em>)}</div>
          </div>
          {km != null && <div className="kkm">{dist(km)}</div>}
          <button className={`kgo press ${i === 0 && !top ? '' : 'dim'}`} onClick={(e) => { e.stopPropagation(); rideTo(d, st.directNav, go); }} aria-label={`Ride to ${d.name}`}><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z" /></svg></button>
        </div>
      ))}
      {list.length === 0 && <div className="kcard kempty"><b>No shops match</b><span>Try another district or clear the search.</span></div>}
      <p className="mt-2 text-center text-[11px] text-muted">{status === 'loading' ? 'Getting shops, phones and ratings from Google…' : status === 'nokey' ? 'Add your Google key (Settings → Maps) to see every KTM shop with ratings and opening hours.' : status === 'error' ? 'Google shop details could not load; showing DPMC\'s KTM list.' : 'KTM network from DPMC + shops, ratings and hours from Google.'}</p>
    </div>
  );
}

/** One shop: photo, rating, phone, hours, Go now / Preview route */
export function KtmShop() {
  const go = useNavigate();
  const { id } = useParams();
  const { all } = useShops();
  const found = all.find((x) => x.d.id === decodeURIComponent(id ?? ''));
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('rl.ktmShop') || 'null') as KtmDealer | null; } catch { return null; } })();
  const d = found?.d ?? saved;
  const km = found?.km ?? null;
  if (!d) return <div className="kpage"><p className="mt-20 text-center text-muted">Shop not found.</p></div>;
  const today = d.hours?.[(new Date().getDay() + 6) % 7];
  return (
    <div className="kpage">
      <button className="ibtn press mb-3" onClick={() => go(-1)} aria-label="Back"><svg width="18" height="18" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <div className="kshop-photo">{d.photo ? <img src={d.photo} alt="" /> : <span className="text-[44px]">🔧</span>}</div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-[22px] font-extrabold leading-tight">{d.name}</h2>{d.rating && <div className="kstar">{stars(d.rating)}{d.reviews ? ` · ${d.reviews} Google reviews` : ''}</div>}{d.recommended && <span className="krec-tag !static mt-1 inline-block !rounded-lg">RECOMMENDED</span>}</div>
        {today && <span className="kopen">{today.split(': ').slice(1).join(': ') || today}</span>}
      </div>
      <div className="grp mt-3">
        {d.phone && <a className="li" href={`tel:${d.phone}`}><i>📞</i>{d.phone.replace(/^(\d{3})(\d{3})(\d+)$/, '$1 $2 $3')}<em>Call</em></a>}
        {d.phone && <a className="li" href={`https://wa.me/94${d.phone.replace(/^0/, '')}`}><i>💬</i>WhatsApp<em>Message</em></a>}
        <div className="li"><i>📍</i><span className="min-w-0 flex-1 truncate">{d.address}</span><em>{dist(km)}</em></div>
        {d.hours?.length ? <div className="li !items-start"><i>🕘</i><span className="flex-1 text-[12.5px] font-medium leading-relaxed">{d.hours.map((h) => <span key={h} className="block">{h}</span>)}</span></div> : null}
        <div className="li"><i>🛠️</i>{d.tags.join(', ')}<em>{d.district ?? ''}</em></div>
      </div>
      <div className="mt-3 flex gap-2.5">
        <button className="kbtn press" onClick={() => rideTo(d, false, go)}>Preview route</button>
        <button className="kbtn acc press" onClick={() => rideTo(d, true, go)}><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z" /></svg>Go now</button>
      </div>
      {d.mapsUrl && <a className="mt-3 block text-center text-[12px] text-muted underline" href={d.mapsUrl}>Open in Google Maps</a>}
    </div>
  );
}
