import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SavedPlace } from '../../lib/data/types';
import type { Place } from '../../lib/nav/types';
import { Icon, type IconName } from '../Icon';
import { uid } from '../../lib/format';

export const FAV_ICONS: IconName[] = ['star', 'wrench', 'fuel', 'food', 'work', 'home', 'bike', 'parking', 'hospital', 'pin'];
export const favName = (p: { label?: string; name: string }) => p.label?.trim() || p.name;

/** Save or edit a favourite with your own name and icon. */
export function FavouriteDialog({ place, existing, onSave, onDelete, onClose }: {
  place: Place | null; existing?: SavedPlace; onSave: (p: SavedPlace) => void; onDelete?: () => void; onClose: () => void;
}) {
  const [label, setLabel] = useState('');
  const [icon, setIcon] = useState<IconName>('star');
  useEffect(() => { setLabel(existing ? favName(existing) : place?.name ?? ''); setIcon((existing?.icon as IconName) ?? 'star'); }, [place, existing]);
  if (!place && !existing) return null;
  const base = existing ?? place!;
  const save = () => {
    onSave({ id: existing?.id ?? `fav-${uid()}`, name: existing?.name ?? place!.name, address: base.address, location: base.location, kind: 'favourite', ts: existing?.ts ?? Date.now(), label: label.trim() || undefined, icon });
    onClose();
  };
  return createPortal(
    <div className="backdrop grid place-items-end p-3 sm:place-items-center" onClick={onClose}>
      <div className="card modal ktm-cut w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={existing ? 'Edit favourite' : 'Save favourite'}>
        <div className="display text-2xl">{existing ? 'Edit favourite' : 'Save as favourite'}</div>
        <div className="text-xs text-muted">{base.name}{base.address ? ` · ${base.address}` : ''}</div>
        <label className="block space-y-1"><span className="label">Name</span>
          <input className="input" autoFocus value={label} maxLength={30} placeholder="e.g. My mechanic, Mum's house" onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </label>
        <div className="flex flex-wrap gap-2">
          {FAV_ICONS.map((ic) => (
            <button key={ic} className={`press grid h-11 w-11 place-items-center rounded-xl border ${icon === ic ? 'border-accent bg-accent text-black' : 'border-line bg-panel2'}`} onClick={() => setIcon(ic)} aria-label={`Icon ${ic}`} aria-pressed={icon === ic}><Icon name={ic} size={20} /></button>
          ))}
        </div>
        <div className="flex gap-2">
          <button className="btn btn-primary press flex-1" onClick={save}><Icon name="star" size={18} /> Save</button>
          {existing && onDelete && <button className="btn btn-danger press" onClick={() => { onDelete(); onClose(); }} aria-label="Delete favourite"><Icon name="trash" size={18} /></button>}
          <button className="btn press" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>, document.body);
}
