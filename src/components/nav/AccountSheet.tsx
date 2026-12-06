import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../Icon';
import { Avatar, useActiveRider } from '../Riders';
import { useSettings } from '../../state/settings';
import { useAuth } from '../../lib/auth/AuthContext';
import { formatPlate } from '../BikeBits';

/** Account button on the map: your name (editable), who is riding, theme, and shortcuts. */
export function AccountButton({ onOpen }: { onOpen: () => void }) {
  const { rider } = useActiveRider();
  return (
    <button className="press pointer-events-auto grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full border border-line bg-panel/95 shadow-xl backdrop-blur" onClick={onOpen} aria-label="Account">
      <Avatar r={rider} size={34} />
    </button>
  );
}

export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { rider, riders, bike, activate, upsert } = useActiveRider();
  const st = useSettings();
  const { user, mode, signOut } = useAuth();
  const go = useNavigate();
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (open) { setName(rider?.name ?? ''); setSaved(false); } }, [open, rider?.id]); // eslint-disable-line
  if (!open) return null;
  const save = () => { if (!rider || !name.trim()) return; upsert({ ...rider, name: name.trim() }); st.set('riderName', name.trim()); setSaved(true); setTimeout(onClose, 450); };
  const to = (path: string) => { onClose(); go(path); };

  return createPortal(
    <div className="backdrop grid place-items-end p-3 sm:place-items-center" onClick={onClose}>
      <div className="card modal ktm-cut w-full max-w-md space-y-4 p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Account">
        <div className="flex items-center gap-3">
          <Avatar r={rider ? { ...rider, name: name || rider.name } : undefined} size={56} />
          <div className="min-w-0 flex-1">
            <div className="display truncate text-2xl">{name || 'Rider'}</div>
            <div className="truncate text-xs text-muted">{bike ? `${bike.nickname}${bike.plate ? ' · ' + formatPlate(bike.plate) : ''}` : 'No bike added yet'} · {mode === 'local' ? 'Saved on this phone' : user?.email}</div>
          </div>
          <button className="fab press !h-10 !w-10" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>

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

        <div className="space-y-1.5"><span className="label">Theme</span>
          <div className="seg">{(['auto', 'light', 'dark'] as const).map((t) => (
            <button key={t} className={`press ${st.theme === t ? 'on' : ''}`} onClick={() => st.set('theme', t)} aria-pressed={st.theme === t}>{t === 'auto' ? 'Auto' : t === 'light' ? 'Light' : 'Dark'}</button>))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button className="qa press flex-col !py-3" onClick={() => to('/garage')}><Icon name="bike" />My bikes</button>
          <button className="qa press flex-col !py-3" onClick={() => to('/settings')}><Icon name="edit" />Riders</button>
          <button className="qa press flex-col !py-3" onClick={() => to('/settings')}><Icon name="gauge" />Settings</button>
        </div>
        {mode !== 'local' && <button className="btn press w-full" onClick={() => { onClose(); void signOut(); }}>Sign out</button>}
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
