import { useEffect, useState } from 'react';
import { useCollection } from '../state/data';
import { useSettings } from '../state/settings';
import { useAuth } from '../lib/auth/AuthContext';
import type { Bike, Rider } from '../lib/data/types';
import { uid } from '../lib/format';
import { formatPlate } from './BikeBits';
import { Icon } from './Icon';
import { Expand } from './Sheet';

const COLOURS = ['#ff6600', '#e11d48', '#2563eb', '#16a34a', '#eab308', '#a855f7'];
const BLOOD = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

let migrated = false;
/** Active rider + their bike, with a one-time migration from the old single "rider name" setting. */
export function useActiveRider() {
  const riders = useCollection<Rider>('riders');
  const bikes = useCollection<Bike>('bikes');
  const st = useSettings();
  const { user } = useAuth();
  useEffect(() => {
    // many components use this hook at once: only the first may create the starter profile
    if (riders.loading || riders.items.length || !user || migrated) return;
    migrated = true;
    const r: Rider = { id: uid(), name: st.riderName || (user.name !== 'Rider' ? user.name : 'Me'), bikeId: st.activeBikeId || bikes.items[0]?.id, createdAt: Date.now() };
    riders.upsert(r); st.set('activeRiderId', r.id);
  }, [riders.loading, riders.items.length, user]); // eslint-disable-line
  const rider = riders.items.find((r) => r.id === st.activeRiderId) ?? riders.items[0];
  const bike = bikes.items.find((b) => b.id === rider?.bikeId) ?? bikes.items.find((b) => b.id === st.activeBikeId) ?? bikes.items[0];
  const activate = (r: Rider) => { st.set('activeRiderId', r.id); if (r.bikeId) st.set('activeBikeId', r.bikeId); };
  return { riders: riders.items, rider, bike, bikes: bikes.items, activate, upsert: riders.upsert, remove: riders.remove };
}

export function Avatar({ r, size = 36 }: { r?: Rider; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-full font-extrabold text-black" style={{ width: size, height: size, fontSize: size * 0.38, background: r?.colour ?? '#ff6600' }}>
      {r?.photo ? <img src={r.photo} alt="" className="h-full w-full object-cover" draggable={false} /> : initials(r?.name ?? '?')}
    </span>
  );
}

/** Shrink a picked photo to a 320 px square JPEG so it stays tiny on the phone. */
export function squarePhoto(file: File, px = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas'); c.width = c.height = px;
      c.getContext('2d')!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, px, px);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo')); };
    img.src = url;
  });
}

/** Avatar with a camera badge: tap to add or change the rider's photo (Photos or Camera on iPhone). */
export function PhotoAvatar({ r, size = 64, onPhoto }: { r?: Rider; size?: number; onPhoto: (dataUrl: string | undefined) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="relative shrink-0">
      <label className="press block cursor-pointer rounded-full" style={{ boxShadow: '0 0 0 3px var(--panel), 0 0 0 5px var(--accent)' }} aria-label={r?.photo ? 'Change profile photo' : 'Add profile photo'}>
        <Avatar r={r} size={size} />
        <input type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
          setBusy(true); try { onPhoto(await squarePhoto(f)); } catch { /* unreadable image */ } finally { setBusy(false); }
        }} />
        <span className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full border-2 border-panel bg-accent text-black">
          {busy ? <span className="h-2.5 w-2.5 animate-ping rounded-full bg-black" /> : <Icon name="camera" size={13} strokeWidth={2.4} />}
        </span>
      </label>
    </div>
  );
}

/** Rider profiles: create, edit, switch, delete. */
export function RiderProfiles() {
  const { riders, rider, bikes, activate, upsert, remove } = useActiveRider();
  const [editing, setEditing] = useState<string | null>(null);
  const add = () => { const r: Rider = { id: uid(), name: '', bikeId: bikes[0]?.id, colour: COLOURS[riders.length % COLOURS.length], createdAt: Date.now() }; upsert(r); setEditing(r.id); };

  return (
    <section className="card rise space-y-2 p-4">
      <div className="flex items-center justify-between"><div className="label">Rider profiles</div><button className="qa press !py-1.5" onClick={add}><Icon name="plus" size={14} />New rider</button></div>
      {riders.map((r) => {
        const b = bikes.find((x) => x.id === r.bikeId);
        const active = r.id === rider?.id;
        const open = editing === r.id;
        return (
          <div key={r.id} className={`overflow-hidden rounded-xl border ${active ? 'border-accent bg-accent/10' : 'border-line'}`}>
            <div className="flex items-center gap-3 p-2">
              <Avatar r={r} />
              <button className="min-w-0 flex-1 text-left" onClick={() => activate(r)} aria-label={`Ride as ${r.name || 'new rider'}`}>
                <div className="truncate font-extrabold uppercase">{r.name || 'New rider'}</div>
                <div className="truncate text-xs text-muted">{b ? `${b.nickname}${b.plate ? ' · ' + formatPlate(b.plate) : ''}` : 'No bike chosen'}{r.bloodGroup ? ` · ${r.bloodGroup}` : ''}</div>
              </button>
              {active ? <span className="badge bg-accent text-black">Riding</span> : <button className="qa press !py-1.5" onClick={() => activate(r)}>Ride as</button>}
              <button className="fab press !h-9 !w-9" onClick={() => setEditing(open ? null : r.id)} aria-label="Edit rider" aria-expanded={open}><Icon name="edit" size={16} /></button>
            </div>
            <Expand open={open}>
              <div className="grid gap-2 border-t border-line p-3">
                <div className="flex items-center gap-3">
                  <PhotoAvatar r={r} size={56} onPhoto={(photo) => upsert({ ...r, photo })} />
                  <div className="text-xs text-muted">Tap the photo to {r.photo ? 'change it' : 'add one'}.{r.photo && <> <button className="underline" onClick={() => upsert({ ...r, photo: undefined })}>Remove photo</button></>}</div>
                </div>
                <input className="input" placeholder="Rider name" value={r.name} autoFocus={!r.name} onChange={(e) => upsert({ ...r, name: e.target.value })} maxLength={24} />
                <select className="input" value={r.bikeId ?? ''} onChange={(e) => upsert({ ...r, bikeId: e.target.value || undefined })}>
                  <option value="">No bike</option>
                  {bikes.map((x) => <option key={x.id} value={x.id}>{x.nickname}{x.plate ? ` · ${formatPlate(x.plate)}` : ''}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input className="input" type="tel" placeholder="Phone" value={r.phone ?? ''} onChange={(e) => upsert({ ...r, phone: e.target.value })} />
                  <select className="input" value={r.bloodGroup ?? ''} onChange={(e) => upsert({ ...r, bloodGroup: e.target.value || undefined })} aria-label="Blood group">{BLOOD.map((g) => <option key={g} value={g}>{g || 'Blood group'}</option>)}</select>
                  <input className="input" placeholder="Emergency contact" value={r.emergencyName ?? ''} onChange={(e) => upsert({ ...r, emergencyName: e.target.value })} />
                  <input className="input" type="tel" placeholder="Their phone" value={r.emergencyPhone ?? ''} onChange={(e) => upsert({ ...r, emergencyPhone: e.target.value })} />
                </div>
                <div className="flex gap-2">{COLOURS.map((c) => <button key={c} className={`press h-8 w-8 rounded-full border-2 ${r.colour === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} onClick={() => upsert({ ...r, colour: c })} aria-label={`Colour ${c}`} />)}</div>
                <div className="flex gap-2">
                  <button className="btn btn-primary press flex-1" onClick={() => setEditing(null)}>Done</button>
                  {riders.length > 1 && <button className="btn btn-danger press" onClick={() => { if (confirm(`Delete rider ${r.name || ''}?`)) { remove(r.id); setEditing(null); } }}><Icon name="trash" size={16} /></button>}
                </div>
              </div>
            </Expand>
          </div>
        );
      })}
      {riders.length === 0 && <div className="text-sm text-muted">Setting up your profile…</div>}
    </section>
  );
}
