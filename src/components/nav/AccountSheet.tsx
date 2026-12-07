import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../Icon';
import { Avatar, PhotoAvatar, useActiveRider } from '../Riders';
import { BikeColourPicker, ColourDot, colourName } from '../BikeColour';
import { useCollection } from '../../state/data';
import type { Bike } from '../../lib/data/types';
import { useSettings } from '../../state/settings';
import { useAuth } from '../../lib/auth/AuthContext';
import { formatPlate } from '../BikeBits';
import { useDashLink } from '../../lib/ble/dashLink';
import { useBle } from '../../lib/ble/store';
import { StatusStrip } from './StatusStrip';

/** Account button on the map: your name (editable), who is riding, theme, and shortcuts. */
export function AccountButton({ onOpen }: { onOpen: () => void }) {
  const { rider } = useActiveRider();
  return (
    <button className="press pointer-events-auto grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full bg-panel/95 shadow-xl backdrop-blur" style={{ boxShadow: '0 0 0 2px var(--accent), 0 8px 22px rgba(0,0,0,.4)' }} onClick={onOpen} aria-label="Account">
      <Avatar r={rider} size={42} />
    </button>
  );
}

/** Google-Maps-style menu behind the avatar: profile, bike, dashboard, maps and settings in one place. */
export function AccountSheet({ open, onClose, onMapType }: { open: boolean; onClose: () => void; onMapType?: () => void }) {
  const { rider, riders, bike, activate, upsert } = useActiveRider();
  const st = useSettings();
  const { user, mode, signOut } = useAuth();
  const dash = useDashLink((d) => d.state);
  const bikesCol = useCollection<Bike>('bikes');
  const bt = useBle((b) => b.state);
  const go = useNavigate();
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (open) { setName(rider?.name ?? ''); setSaved(false); setEditing(false); } }, [open, rider?.id]); // eslint-disable-line
  if (!open) return null;
  const save = () => { if (!rider || !name.trim()) return; upsert({ ...rider, name: name.trim() }); st.set('riderName', name.trim()); setSaved(true); setTimeout(() => setEditing(false), 450); };
  const to = (path: string) => { onClose(); go(path); };
  const dashLabel = dash === 'ready' ? ['Ready ✓', 'text-green-500'] : dash === 'handshaking' ? ['Linking…', 'text-amber-400'] : bt === 'connected' ? ['Bike connected', 'text-amber-400'] : ['Not connected', 'text-muted'];
  const styleName = { default: 'Default', satellite: 'Satellite', terrain: 'Terrain' }[st.mapStyle ?? 'default'];
  const Row = ({ icon, label, right, rightCls = 'text-muted', onClick, accent }: { icon: string; label: string; right?: string; rightCls?: string; onClick: () => void; accent?: boolean }) => (
    <button className="pm-row press" onClick={onClick}>
      <Icon name={icon as any} size={22} className={accent ? 'text-accent' : ''} />
      <span className="flex-1 text-left">{label}</span>
      {right && <span className={`text-xs font-semibold ${rightCls}`}>{right}</span>}
    </button>
  );

  return createPortal(
    <div className="pm-wrap" onClick={onClose}>
      <div className="pm-panel pop" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Account">
        <div className="flex items-center justify-end px-1 pb-2">
          <button className="press px-2 py-1 text-[15px] font-bold text-accent" onClick={onClose}>Done</button>
        </div>

        <div className="pm-group !p-3">
          <div className="flex items-center gap-3">
            <PhotoAvatar r={rider ? { ...rider, name: name || rider.name } : undefined} size={54} onPhoto={(photo) => rider && upsert({ ...rider, photo })} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[17px] font-extrabold">{rider?.name || 'Rider'}</div>
              <div className="flex items-center gap-1.5 truncate text-xs text-muted">{bike ? <><ColourDot hex={bike.colour} size={10} /><span className="truncate">{bike.nickname}{bike.colour ? ` · ${colourName(bike.colour)}` : ''}{bike.plate ? ' · ' + formatPlate(bike.plate) : ''}</span></> : 'No bike added yet'}</div>
            </div>
            <button className="press grid h-9 w-9 place-items-center text-muted" onClick={() => setEditing((v) => !v)} aria-expanded={editing} aria-label="Edit profile"><Icon name={editing ? 'chevronUp' : 'chevronDown'} size={22} className={`transition-transform`} /></button>
          </div>
          {editing && (
            <div className="mt-3 space-y-3 border-t border-line pt-3">
              <label className="block space-y-1"><span className="label">Your name</span>
                <div className="flex gap-2">
                  <input className="input flex-1" value={name} maxLength={28} placeholder="Name shown on the map" onChange={(e) => { setName(e.target.value); setSaved(false); }} onKeyDown={(e) => e.key === 'Enter' && save()} />
                  <button className="btn btn-primary press" onClick={save} disabled={!name.trim()}>{saved ? <Icon name="check" size={18} /> : 'Save'}</button>
                </div>
              </label>
              {riders.length > 1 && (
                <div className="space-y-1.5"><span className="label">Who's riding</span>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto">{riders.map((r) => (
                    <button key={r.id} className={`chip press shrink-0 ${r.id === rider?.id ? '!border-accent text-accent' : ''}`} onClick={() => activate(r)}>{r.name || 'Rider'}</button>))}
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted">Tap your photo to {rider?.photo ? 'change it' : 'add one'}.</span>
                {rider?.photo && <button className="font-bold text-accent" onClick={() => upsert({ ...rider, photo: undefined })}>Remove photo</button>}
              </div>
              {bike && <div className="space-y-1"><span className="label">{bike.nickname} colour</span><BikeColourPicker value={bike.colour} onChange={(c) => bikesCol.upsert({ ...bike, colour: c })} /></div>}
              <div className="text-xs text-muted">{mode === 'local' ? 'Saved on this phone' : user?.email}</div>
            </div>
          )}
        </div>

        <div className="pm-group">
          <Row icon="user" label="Your profile & riders" accent onClick={() => to('/settings')} />
          <button className="pm-row press" onClick={() => to('/garage')}>
            <Icon name="bike" size={22} className="text-accent" /><span className="flex-1 text-left">My bike (Garage)</span>
            {bike?.colour && <span className="flex items-center gap-1.5 text-xs font-semibold text-muted"><ColourDot hex={bike.colour} size={11} />{colourName(bike.colour)}</span>}
          </button>
          <Row icon="bluetooth" label="Dashboard (TFT)" accent right={dashLabel[0]} rightCls={dashLabel[1]} onClick={() => to('/connect')} />
        </div>

        <div className="flex justify-center pt-3"><StatusStrip /></div>

        <div className="pm-group">
          <Row icon="timeline" label="Your timeline" onClick={() => to('/rides')} />
          <Row icon="pin" label="Saved places" onClick={() => to('/places')} />
          <Row icon="map" label="Map type" right={styleName} onClick={() => { onClose(); onMapType?.(); }} />
          <Row icon="download" label="Offline maps" onClick={() => to('/settings#offline')} />
          <Row icon="sun" label="Theme" right={st.theme === 'auto' ? 'Auto' : st.theme === 'light' ? 'Light' : 'Dark'}
            onClick={() => st.set('theme', st.theme === 'auto' ? 'light' : st.theme === 'light' ? 'dark' : 'auto')} />
          <Row icon="cog" label="Settings" onClick={() => to('/settings')} />
          <Row icon="help" label="Help & how to connect" onClick={() => to('/connect')} />
          {mode !== 'local' && <Row icon="close" label="Sign out" onClick={() => { onClose(); void signOut(); }} />}
        </div>
      </div>
    </div>, document.body);
}

/** Google-style "Map type" sheet: base look + map details. All free; live traffic needs a Google key. */
export function MapTypeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const st = useSettings();
  if (!open) return null;
  const types = [
    { id: 'default', label: 'Default', bg: 'linear-gradient(135deg,#1e2128 40%,#3a3f4b 41%,#3a3f4b 47%,#1e2128 48%)' },
    { id: 'satellite', label: 'Satellite', bg: 'radial-gradient(circle at 30% 30%,#5a7d45,#2d4524 45%,#4a4836 75%)' },
    { id: 'terrain', label: 'Terrain', bg: 'repeating-radial-gradient(circle at 60% 60%,#3d4330 0 6px,#556040 6px 8px)' },
  ] as const;
  const details = [
    { k: 'buildings3d', label: '3D buildings', icon: 'home', color: '#ff6a00' },
    { k: 'noBikeRoads', label: 'Bike roads', icon: 'route', color: '#22c55e' },
    { k: 'showPois', label: 'Fuel & POIs', icon: 'fuel', color: '#38bdf8' },
  ] as const;
  return createPortal(
    <div className="backdrop grid place-items-end" onClick={onClose}>
      <div className="mt-sheet pop w-full max-w-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Map type">
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <span className="text-[16px] font-extrabold">Map type</span>
          <button className="fab press !h-9 !w-9" onClick={onClose} aria-label="Close map type"><Icon name="close" size={16} /></button>
        </div>
        <div className="grid grid-cols-3 gap-3 px-5 pt-2">
          {types.map((t) => (
            <button key={t.id} className={`mt-tile press ${st.mapStyle === t.id ? 'on' : ''}`} onClick={() => st.set('mapStyle', t.id)} aria-pressed={st.mapStyle === t.id}>
              <i style={{ background: t.bg }} />{t.label}
            </button>))}
        </div>
        <div className="px-5 pb-1 pt-4 text-[15px] font-extrabold">Map details</div>
        <div className="grid grid-cols-4 gap-2 px-5">
          {details.map((d) => {
            const on = !!(st as any)[d.k];
            return (
              <button key={d.k} className={`mt-detail press ${on ? 'on' : ''}`} onClick={() => st.set(d.k as any, !on)} aria-pressed={on}>
                <i style={{ color: d.color }}><Icon name={d.icon as any} size={24} /></i>{d.label}
              </button>);
          })}
          <button className="mt-detail press opacity-40" disabled aria-disabled title="Needs a Google API key"><i><Icon name="traffic" size={24} /></i>Traffic*</button>
        </div>
        <div className="px-5 pb-5 pt-3 text-[11px] leading-snug text-muted">
          *Live traffic needs a Google API key. Bike roads marks expressways (no motorcycles) in red.
        </div>
      </div>
    </div>, document.body);
}

/** Step-by-step: getting a place from Google Maps into RideLink. */
export function PasteHelp({ open, onClose, onPaste }: { open: boolean; onClose: () => void; onPaste: () => void }) {
  if (!open) return null;
  const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <li className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-extrabold text-black">{n}</span><span className="pt-0.5 text-sm">{children}</span></li>
  );
  return createPortal(
    <div className="backdrop grid place-items-end p-3 sm:place-items-center" onClick={onClose}>
      <div className="card modal ktm-cut w-full max-w-md space-y-4 p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to paste a Google Maps place">
        <div className="display text-2xl">Place from Google Maps</div>
        <div className="space-y-2">
          <div className="label">Share link (easiest)</div>
          <ol className="space-y-2.5">
            <Step n={1}>Open <b>Google Maps</b> and search the place (e.g. EFI Bike House).</Step>
            <Step n={2}>Tap the place, then <b>Share</b> → <b>Copy</b> (or Copy link).</Step>
            <Step n={3}>Come back to RideLink and tap <b>Paste & go</b>. The route opens by itself.</Step>
          </ol>
        </div>
        <div className="space-y-2">
          <div className="label">Or coordinates (any spot, even without a name)</div>
          <ol className="space-y-2.5">
            <Step n={1}>In Google Maps, <b>press and hold</b> on the exact spot until a red pin drops.</Step>
            <Step n={2}>The numbers at the top (like <span className="font-mono">6.85424, 81.24797</span>) are the coordinates. Tap them to copy.</Step>
            <Step n={3}>Tap <b>Paste & go</b> here.</Step>
          </ol>
        </div>
        <div className="rounded-xl bg-panel2 p-3 text-xs text-muted">iPhone may ask “Allow Paste?”. Tap <b>Allow</b>. To stop it asking: iPhone Settings → RideLink → Paste from Other Apps → Allow.</div>
        <div className="flex gap-2">
          <button className="btn btn-primary press flex-1" onClick={() => { onClose(); onPaste(); }}><Icon name="pin" size={18} /> Paste & go</button>
          <button className="btn press" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>, document.body);
}
