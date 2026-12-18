import { useEffect, useState } from 'react';
import { isAndroid } from '../../lib/native/platform';
import { DragSheet } from '../DragSheet';
import { GlowField } from '../GlowField';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../Icon';
import { Avatar, PhotoAvatar, useActiveRider } from '../Riders';
import { ColourDot } from '../BikeColour';
import { BikePicker } from '../BikePicker';
import { Expand } from '../Sheet';
import { modelById, paintName } from '../../lib/data/models';
import { useConnectivity } from '../../lib/native/connectivity';
import { useNav } from '../../state/nav';
import { lastBackupAt } from '../../lib/backup';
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
  const [picker, setPicker] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [more, setMore] = useState(false);
  const bikeModel = bike ? modelById(bike.modelId) : undefined;
  const conn = useConnectivity();
  const fix = useNav((n) => n.fixQuality);
  const statusWords = [fix === 'precise' ? 'GPS good' : fix === 'coarse' ? 'GPS weak' : 'GPS searching', conn.link === 'wifi' ? 'Wi-Fi' : conn.link === 'cellular' ? 'Mobile data' : conn.online ? 'Online' : 'No signal', st.useOffline === false ? 'Offline map off' : 'Offline map on'].join(' · ');
  const bt = useBle((b) => b.state);
  const go = useNavigate();
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  // the menu grows out of the avatar and shrinks back into it (mockup 9)
  const [closing, setClosing] = useState(false);
  const [origin, setOrigin] = useState('90% 0%');
  useEffect(() => {
    if (!open) return;
    setClosing(false);
    // the card sits just above your photo (bottom right): grow out of it
    setOrigin('94% 112%');
  }, [open]);
  const close = () => { setClosing(true); setTimeout(() => { setClosing(false); onClose(); }, 230); };
  useEffect(() => { if (open) { setName(rider?.name ?? ''); setSaved(false); setEditing(false); setMore(false); } }, [open, rider?.id]); // eslint-disable-line
  if (!open) return null;
  const save = () => { if (!rider || !name.trim()) return; upsert({ ...rider, name: name.trim() }); st.set('riderName', name.trim()); setSaved(true); setTimeout(() => setEditing(false), 450); };
  const to = (path: string) => { onClose(); go(path); };
  const dashLabel = dash === 'ready' ? ['Ready ✓', 'text-green-500'] : dash === 'handshaking' ? ['Linking…', 'text-amber-400'] : bt === 'connected' ? ['Bike connected', 'text-amber-400'] : ['Not connected', 'text-muted'];
  const styleName = { default: 'Default', satellite: 'Satellite', terrain: 'Terrain' }[st.mapStyle ?? 'default'];
  const Row = ({ icon, label, right, rightCls = 'text-muted', onClick, accent }: { icon: string; label: string; right?: string; rightCls?: string; onClick: () => void; accent?: boolean }) => (
    <button className="pm-row press" onClick={onClick}>
      <span className="pm-ic"><Icon name={icon as any} size={18} /></span>
      <span className="flex-1 text-left">{label}</span>
      {right && <span className={`text-xs font-semibold ${rightCls}`}>{right}</span>}
      <Icon name="chevronRight" size={15} className="text-muted" />
    </button>
  );

  // half sheet from the bottom (like Map tools): nothing else on screen is covered, soft glows behind it
  return (
    <DragSheet onClose={onClose} label="Account">
      <GlowField count={5} className="pms-glow" />
      <div className="pmE pmS">
        <div className="pm-group pme-hero !mt-0">
          <GlowField count={3} />
          <div className="relative flex items-center gap-3">
            <PhotoAvatar r={rider ? { ...rider, name: name || rider.name } : undefined} size={48} onPhoto={(photo) => rider && upsert({ ...rider, photo })} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[16px] font-bold leading-tight">{rider?.name || 'Rider'}</div>
              {bike ? (
                <button className="bike-chip press mt-1.5" onClick={() => setPicker(true)} aria-label="Change bike model and colour">
                  <ColourDot hex={bike.colour} size={15} />
                  <span className="truncate">{bikeModel?.short ?? bike.nickname}{bike.colour ? ` · ${paintName(bike.modelId, bike.colour)}` : ''}</span>
                  <Icon name="chevronDown" size={14} className="shrink-0 text-muted" />
                </button>
              ) : <button className="bike-chip press mt-1.5" onClick={() => to('/garage')}>+ Add your bike</button>}
            </div>
            <button className="press grid h-8 w-8 shrink-0 place-items-center self-start text-muted" onClick={() => setEditing((v) => !v)} aria-expanded={editing} aria-label="Edit profile"><Icon name={editing ? 'chevronUp' : 'edit'} size={16} /></button>
          </div>
          <div className="relative mt-2 flex items-center gap-2">
            <span className={`pme-tft ${dash === 'ready' ? 'on' : ''}`}>● TFT {dash === 'ready' ? 'connected' : dashLabel[0].toLowerCase()}</span>
            <StatusStrip />
            <span className="truncate text-[11px] text-muted">{statusWords}</span>
          </div>
          {editing && (
            <div className="relative mt-3 space-y-3 border-t border-line pt-3">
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
              <div className="text-xs text-muted">{mode === 'local' ? 'Saved on this phone' : user?.email}</div>
            </div>
          )}
        </div>

        <div className="pme-q4">
          {([['bike', 'Garage', '/garage'], ['bluetooth', 'TFT', '/connect'], ['timeline', 'Timeline', '/rides'], ['pin', 'Places', '/places']] as const).map(([ic, label, path], i) => (
            <button key={path} className={`press ${ic === 'bluetooth' && dash === 'ready' ? 'on' : ''}`} style={{ animationDelay: `${80 + i * 40}ms` }} onClick={() => to(path)}><Icon name={ic as any} size={20} />{label}</button>
          ))}
        </div>

        <div className="pm-group">
          <button className="pme-more press" onClick={() => setMore((v) => !v)} aria-expanded={more}>
            <span>More · map, offline, theme, settings</span>
            <Icon name="chevronDown" size={16} className={`text-muted transition-transform duration-300 ${more ? 'rotate-180' : ''}`} />
          </button>
          <Expand open={more}>
          <Row icon="user" label="Your profile & riders" onClick={() => to('/settings')} />
          <Row icon="map" label="Map type" right={styleName} onClick={() => { onClose(); onMapType?.(); }} />
          <Row icon="download" label="Offline maps" right={st.useOffline === false ? 'Off' : 'On'} onClick={() => to('/offline')} />
          <Row icon="info" label="About Gen3 Connect" onClick={() => to('/about')} />
          <button className="pm-row press" onClick={() => setThemeOpen((v) => !v)} aria-expanded={themeOpen}>
            <span className="pm-ic"><Icon name="sun" size={18} /></span>
            <span className="flex-1 text-left">Theme</span>
            <span className="text-xs font-semibold text-muted">{st.theme === 'auto' ? 'Auto' : st.theme === 'light' ? 'Light' : 'Dark'}</span>
            <Icon name="chevronDown" size={16} className={`text-muted transition-transform duration-300 ${themeOpen ? 'rotate-180' : ''}`} />
          </button>
          {/* sub-menu slides down under the row */}
          <Expand open={themeOpen}>
            <div className="theme-sub">
              {([['auto', 'Auto', 'Follows sunrise and sunset'], ['light', 'Light', 'Bright map and screens'], ['dark', 'Dark', 'Easy on the eyes at night']] as const).map(([id, name, hint], i) => (
                <button key={id} className={`theme-opt press ${st.theme === id ? 'on' : ''}`} style={{ animationDelay: `${i * 45}ms` }} aria-pressed={st.theme === id}
                  onClick={() => { st.set('theme', id); setTimeout(() => setThemeOpen(false), 260); }}>
                  <span className={`theme-sw ${id}`} />
                  <span className="min-w-0 flex-1 text-left"><span className="block text-[14px] font-semibold">{name}</span><span className="block text-[11px] text-muted">{hint}</span></span>
                  {st.theme === id && <Icon name="check" size={18} className="text-accent" />}
                </button>
              ))}
            </div>
          </Expand>
          <Row icon="cloud" label="Data & backup" right={lastBackupAt() ? '' : 'No backup'} onClick={() => to('/data')} />
          <Row icon="refresh" label="App updates" onClick={() => to('/updates')} />
          <Row icon="cog" label="Settings" onClick={() => to('/settings')} />
          <Row icon="help" label="Help & how to connect" onClick={() => to('/connect')} />
          {mode !== 'local' && <Row icon="close" label="Sign out" onClick={() => { onClose(); void signOut(); }} />}
          </Expand>
        </div>
        <BikePicker open={picker} modelId={bike?.modelId ?? 'duke250-gen3'} colour={bike?.colour} onClose={() => setPicker(false)}
          onPick={(v) => { if (bike) bikesCol.upsert({ ...bike, modelId: v.modelId, colour: v.colour }); }} />
      </div>
    </DragSheet>
  );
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

/** Step-by-step: getting a place from Google Maps into Gen3 Connect. */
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
            <Step n={3}>Come back to Gen3 Connect and tap <b>Paste & go</b>. The route opens by itself.</Step>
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
        {!isAndroid && <div className="rounded-xl bg-panel2 p-3 text-xs text-muted">iPhone may ask “Allow Paste?”. Tap <b>Allow</b>. To stop it asking: iPhone Settings → Gen3 Connect → Paste from Other Apps → Allow.</div>}
        <div className="flex gap-2">
          <button className="btn btn-primary press flex-1" onClick={() => { onClose(); onPaste(); }}><Icon name="pin" size={18} /> Paste & go</button>
          <button className="btn press" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>, document.body);
}
