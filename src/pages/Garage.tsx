import { BikeColourPicker } from '../components/BikeColour';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useCollection } from '../state/data';
import { useSettings } from '../state/settings';
import { useBle } from '../lib/ble/store';
import { ktmGen3 } from '../lib/ble/dashLink';
import { MODELS, modelById, type Evidence } from '../lib/data/models';
import type { Bike, FuelEntry, Trip } from '../lib/data/types';
import { fuelStats } from '../lib/data/maintenance';
import { savePhoto, deletePhoto } from '../lib/data/photos';
import { uid } from '../lib/format';
import { Page, PageHeader } from '../components/Header';
import { BikePhoto, Plate, formatPlate, usePhoto, PROVINCES } from '../components/BikeBits';
import { Icon } from '../components/Icon';
import { Expand } from '../components/Sheet';
import { useAuth } from '../lib/auth/AuthContext';
import { RiderProfiles } from '../components/Riders';

const badge: Record<Evidence, string> = { official: 'bg-green-950 text-green-300', community: 'bg-amber-950 text-amber-300', unverified: 'bg-zinc-800 text-zinc-300' };
const evLabel: Record<Evidence, string> = { official: 'Manufacturer-listed', community: 'Community-reported', unverified: 'Unverified' };

export default function Garage() {
  const { user, mode } = useAuth();
  const bikes = useCollection<Bike>('bikes');
  const trips = useCollection<Trip>('trips');
  const fuel = useCollection<FuelEntry>('fuel');
  const st = useSettings();
  const [adding, setAdding] = useState(false);
  const active = bikes.items.find((b) => b.id === st.activeBikeId) ?? bikes.items[0];

  return (
    <>
      <PageHeader title="My garage" sub={`Hello ${user?.name?.split(" ")[0] ?? "Rider"}`} />
      <Page>
        <div className="grid grid-cols-2 gap-2.5">
          <Link to="/rides" className="kcard press !m-0"><div className="kic">🏍️</div><div className="min-w-0"><b>Ride timeline</b><span>{trips.items.filter((t) => !t.simulated).length} rides</span></div></Link>
          <Link to="/maintenance" className="kcard press !m-0"><div className="kic">⛽</div><div className="min-w-0"><b>Service log</b><span>Fuel & service</span></div></Link>
          <Link to="/vault" className="kcard press !m-0 col-span-2"><div className="kic">📄</div><div className="min-w-0"><b>Document vault</b><span>CR, licence, insurance, revenue licence</span></div></Link>
        </div>
        <RiderProfiles />
        {bikes.items.length === 0 && !adding && (
          <div className="card rise space-y-3 p-6 text-center">
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-accent/15 text-accent"><Icon name="bike" size={44} /></div>
            <div className="display text-3xl">Your garage is empty</div>
            <p className="text-sm text-muted">Add your motorcycle with its number plate and photos. No VIN or chassis number needed.</p>
            <button className="btn btn-primary press w-full" onClick={() => setAdding(true)}><Icon name="plus" /> Add my bike</button>
          </div>
        )}

        {bikes.items.map((b, i) => (
          <BikeCard key={b.id} b={b} i={i} active={b.id === active?.id} onActivate={() => st.set('activeBikeId', b.id)}
            save={(x) => bikes.upsert(x)} remove={() => { (b.photoIds ?? []).forEach(deletePhoto); bikes.remove(b.id); }}
            trips={trips.items.filter((t) => !t.simulated && (t.bikeId === b.id || (!t.bikeId && b.id === active?.id)))}
            fuel={fuel.items.filter((f) => f.bikeId === b.id)} cloud={mode === 'firebase'} />
        ))}

        {adding ? <AddBike onCancel={() => setAdding(false)} onSave={(b) => { bikes.upsert(b); st.set('activeBikeId', b.id); setAdding(false); }} />
          : bikes.items.length > 0 && <button className="btn press w-full" onClick={() => setAdding(true)}><Icon name="plus" /> Add another motorcycle</button>}
      </Page>
    </>
  );
}

function BikeCard({ b, i, active, onActivate, save, remove, trips, fuel, cloud }: {
  b: Bike; i: number; active: boolean; onActivate: () => void; save: (b: Bike) => void; remove: () => void; trips: Trip[]; fuel: FuelEntry[]; cloud: boolean;
}) {
  const m = modelById(b.modelId);
  const ble = useBle();
  const [open, setOpen] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const photos = b.photoIds ?? [];
  const cover = b.coverId ?? photos[0];
  const coverUrl = usePhoto(cover);
  const km = trips.reduce((s, t) => s + t.distanceKm, 0);
  const fs = fuelStats(fuel);
  const kmpl = b.kmPerL || (fs.kmPerL ? +fs.kmPerL.toFixed(1) : 0);
  const range = b.tankL && kmpl ? Math.round(b.tankL * kmpl) : 0;
  const linked = ble.deviceId && b.bleDeviceId === ble.deviceId && ble.state === 'connected';
  const dash = ktmGen3.state === 'ready' && active;

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const f of Array.from(files).slice(0, 12 - photos.length)) ids.push(await savePhoto(f));
      save({ ...b, photoIds: [...photos, ...ids], coverId: b.coverId ?? ids[0] });
    } finally { setBusy(false); }
  };
  const dropPhoto = (id: string) => {
    deletePhoto(id);
    const rest = photos.filter((p) => p !== id);
    save({ ...b, photoIds: rest, coverId: b.coverId === id ? rest[0] : b.coverId });
    setViewer(null);
  };

  return (
    <article className="card rise overflow-hidden" style={{ animationDelay: `${i * 80}ms` }}>
      {/* hero */}
      <div className="relative h-56 overflow-hidden" style={{ background: 'radial-gradient(120% 90% at 70% 40%, #ff7a1a 0%, #e85a00 38%, #2a1608 78%)' }}>
        {coverUrl ? <img src={coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" onClick={() => setViewer(cover!)} />
          : <button className="absolute inset-x-0 top-0 grid h-[55%] place-items-center pt-6 text-white/80" onClick={() => file.current?.click()}><span className="flex flex-col items-center gap-1"><Icon name="camera" size={34} /><span className="text-xs font-bold">Add bike photos</span></span></button>}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
        <div className="absolute left-4 right-4 top-3 flex justify-between">
          {active ? <span className="badge bg-accent text-accentfg">Riding this</span> : <button className="badge press bg-black/60 text-white" onClick={onActivate}>Set as my bike</button>}
          <span className={`badge ${dash ? 'bg-green-600 text-white' : linked ? 'bg-sky-600 text-white' : 'bg-black/60 text-white/80'}`}><Icon name="bluetooth" size={12} />{dash ? 'Dash linked' : linked ? 'Connected' : 'Offline'}</span>
        </div>
        <div className="absolute bottom-3 left-4 right-4">
          <div className="display truncate text-[32px] leading-tight text-white drop-shadow">{b.nickname}</div>
          <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-white/80">{m.label} · {b.year}</div>
          {b.plate && <div className="mt-2"><Plate value={b.plate} /></div>}
        </div>
      </div>

      {/* gallery */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-3">
        {photos.map((id) => (
          <button key={id} className={`press relative shrink-0 ${id === cover ? 'ring-2 ring-accent' : ''} rounded-xl`} onClick={() => setViewer(id)} aria-label="Open photo">
            <BikePhoto id={id} className="h-16 w-20" rounded="rounded-xl" />
          </button>
        ))}
        {photos.length < 12 && (
          <button className="press grid h-16 w-20 shrink-0 place-items-center rounded-xl border border-dashed border-line text-muted" onClick={() => file.current?.click()} aria-label="Add photos" disabled={busy}>
            {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-accent" /> : <Icon name="camera" />}
          </button>
        )}
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
      </div>

      {/* stats */}
      <div className="grid grid-cols-3 gap-2 p-4">
        <Stat label="Odometer" value={`${b.odometerKm.toLocaleString()}`} unit="km" />
        <Stat label="Rides" value={`${trips.length}`} unit={`${km.toFixed(0)} km`} />
        <Stat label={range ? 'Full-tank range' : 'Fuel economy'} value={range ? `${range}` : kmpl ? `${kmpl}` : '—'} unit={range ? 'km' : kmpl ? 'km/L' : 'log fuel'} />
      </div>

      <div className="flex gap-2 px-4 pb-4">
        <Link to="/connect" className="btn press flex-1"><Icon name="bluetooth" size={18} /> Connect</Link>
        <Link to={`/maintenance?bike=${b.id}`} className="btn press flex-1"><Icon name="wrench" size={18} /> Service</Link>
        <button className={`btn press !px-4 ${open ? '!border-accent text-accent' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Edit details"><Icon name="edit" size={18} /></button>
      </div>

      <Expand open={open}>
        <div className="space-y-3 border-t border-line p-4">
          <Field label="Nickname"><input className="input" value={b.nickname} onChange={(e) => save({ ...b, nickname: e.target.value })} /></Field>
          <Field label="Number plate" hint={plateHint(b.plate)}>
            <input className="input font-mono uppercase tracking-widest" placeholder="WP BKX-1234" value={b.plate ?? ''} onChange={(e) => save({ ...b, plate: e.target.value.toUpperCase() })} onBlur={(e) => e.target.value && save({ ...b, plate: formatPlate(e.target.value) })} autoCapitalize="characters" />
          </Field>
          <Field label="Bike colour"><BikeColourPicker value={b.colour} onChange={(c) => save({ ...b, colour: c })} /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Odometer km"><input className="input" type="number" inputMode="numeric" value={b.odometerKm || ''} onChange={(e) => save({ ...b, odometerKm: +e.target.value })} /></Field>
            <Field label="Tank L"><input className="input" type="number" inputMode="decimal" placeholder="13.4" value={b.tankL || ''} onChange={(e) => save({ ...b, tankL: +e.target.value })} /></Field>
            <Field label="km / L"><input className="input" type="number" inputMode="decimal" placeholder={fs.kmPerL ? fs.kmPerL.toFixed(1) : '30'} value={b.kmPerL || ''} onChange={(e) => save({ ...b, kmPerL: +e.target.value })} /></Field>
          </div>
          <Field label="Notes"><textarea className="input !min-h-20 py-2" placeholder="Tyre pressures, mods, insurance renewal…" value={b.notes ?? ''} onChange={(e) => save({ ...b, notes: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-2 text-[11px] font-bold">
            <span className={`chip !py-1 ${badge[m.tftBluetooth]}`}>TFT + Bluetooth: {evLabel[m.tftBluetooth]}</span>
            <span className={`chip !py-1 ${badge[m.thirdPartyNav]}`}>Third-party dash nav: {evLabel[m.thirdPartyNav]}</span>
          </div>
          <p className="text-xs text-muted">{m.notes}</p>
          {cloud && <p className="text-xs text-muted">Photos stay on this phone (not uploaded). Bike details sync to your account.</p>}
          <button className="btn btn-danger press w-full" onClick={() => confirm(`Remove ${b.nickname} and its photos?`) && remove()}><Icon name="trash" size={18} /> Remove bike</button>
        </div>
      </Expand>

      {viewer && <PhotoViewer id={viewer} isCover={viewer === cover} onClose={() => setViewer(null)} onCover={() => { save({ ...b, coverId: viewer }); setViewer(null); }} onDelete={() => dropPhoto(viewer)} />}
    </article>
  );
}

function plateHint(p?: string) {
  if (!p) return 'Sri Lankan format, e.g. WP BKX-1234';
  const prov = formatPlate(p).slice(0, 2);
  return PROVINCES[prov] ? `${PROVINCES[prov]} Province` : 'Saved as typed';
}

function PhotoViewer({ id, isCover, onClose, onCover, onDelete }: { id: string; isCover: boolean; onClose: () => void; onCover: () => void; onDelete: () => void }) {
  const url = usePhoto(id);
  return createPortal(
    <div className="backdrop flex flex-col" onClick={onClose} role="dialog" aria-label="Photo">
      <div className="safe-t flex justify-end p-3"><button className="fab press" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
      <div className="grid flex-1 place-items-center p-3">{url && <img src={url} alt="" className="modal max-h-[70vh] max-w-full rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />}</div>
      <div className="safe-b flex gap-2 p-4" onClick={(e) => e.stopPropagation()}>
        <button className="btn press flex-1" disabled={isCover} onClick={onCover}><Icon name="star" size={18} /> {isCover ? 'Cover photo' : 'Make cover'}</button>
        <button className="btn btn-danger press flex-1" onClick={onDelete}><Icon name="trash" size={18} /> Delete</button>
      </div>
    </div>, document.body);
}

function AddBike({ onCancel, onSave }: { onCancel: () => void; onSave: (b: Bike) => void }) {
  const [f, setF] = useState({ nickname: '', modelId: 'duke250-gen3', year: 2026, odometerKm: 0, plate: '', colour: '#ff6a00' });
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const model = modelById(f.modelId);
  const add = async (fl: FileList | null) => {
    if (!fl?.length) return; setBusy(true);
    try { const ids: string[] = []; for (const x of Array.from(fl).slice(0, 12)) ids.push(await savePhoto(x)); setPhotos((p) => [...p, ...ids]); } finally { setBusy(false); }
  };
  return (
    <section className="card rise space-y-3 p-4">
      <div className="display text-3xl">Add motorcycle</div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {photos.map((id) => <BikePhoto key={id} id={id} className="h-20 w-24 shrink-0" rounded="rounded-xl" />)}
        <button className="press grid h-20 w-24 shrink-0 place-items-center rounded-xl border border-dashed border-line text-muted" onClick={() => file.current?.click()} disabled={busy}>
          {busy ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-accent" /> : <span className="flex flex-col items-center text-xs"><Icon name="camera" />Photos</span>}
        </button>
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>
      <select className="input" value={f.modelId} onChange={(e) => setF({ ...f, modelId: e.target.value, year: modelById(e.target.value).years[0] })}>
        {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      <div className="grid grid-cols-2 gap-2">
        <select className="input" value={f.year} onChange={(e) => setF({ ...f, year: +e.target.value })}>{model.years.map((y) => <option key={y}>{y}</option>)}</select>
        <input className="input" type="number" inputMode="numeric" placeholder="Odometer km" value={f.odometerKm || ''} onChange={(e) => setF({ ...f, odometerKm: +e.target.value })} />
      </div>
      <input className="input" placeholder="Nickname (e.g. Orange Beast)" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} />
      <input className="input font-mono uppercase tracking-widest" placeholder="Number plate: WP BKX-1234" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} autoCapitalize="characters" />
      {f.plate && <div className="pop"><Plate value={f.plate} /></div>}
      <div className="space-y-1"><span className="label">Bike colour</span><BikeColourPicker value={f.colour} onChange={(c) => setF({ ...f, colour: c })} /></div>
      <p className="text-xs text-muted">{model.notes}</p>
      <div className="flex gap-2">
        <button className="btn press flex-1" onClick={() => { photos.forEach(deletePhoto); onCancel(); }}>Cancel</button>
        <button className="btn btn-primary press flex-1" onClick={() => onSave({ id: uid(), nickname: f.nickname.trim() || model.label, modelId: f.modelId, year: f.year, odometerKm: f.odometerKm, createdAt: Date.now(), plate: f.plate ? formatPlate(f.plate) : undefined, colour: f.colour, photoIds: photos, coverId: photos[0] })}>Save bike</button>
      </div>
    </section>
  );
}

const Stat = ({ label, value, unit }: { label: string; value: string; unit: string }) => (
  <div className="rounded-2xl bg-panel2 p-2.5 text-center"><div className="label">{label}</div><div className="display text-2xl leading-tight">{value}</div><div className="text-[11px] text-muted">{unit}</div></div>
);
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block space-y-1"><span className="label">{label}</span>{children}{hint && <span className="block text-xs text-muted">{hint}</span>}</label>
);
