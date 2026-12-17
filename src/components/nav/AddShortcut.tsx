import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SearchBox } from '../SearchBox';
import { Icon, type IconName } from '../Icon';
import type { Place } from '../../lib/nav/types';
import type { LatLng } from '../../lib/geo';
import type { SavedPlace } from '../../lib/data/types';
import { uid } from '../../lib/format';

const ICONS: IconName[] = ['star', 'wrench', 'bike', 'food', 'home', 'hospital', 'fuel', 'parking', 'work', 'pin'];

/** + → search a place, pick an icon and a name; it becomes a round icon on the map. */
export function AddShortcut({ open, onClose, bias, onSave }: { open: boolean; onClose: () => void; bias: LatLng | null; onSave: (p: SavedPlace) => void }) {
  const [place, setPlace] = useState<Place | null>(null);
  const [icon, setIcon] = useState<IconName>('star');
  const [name, setName] = useState('');
  useEffect(() => { if (open) { setPlace(null); setIcon('star'); setName(''); } }, [open]);
  if (!open) return null;
  const save = () => {
    if (!place) return;
    onSave({ id: `fav-${uid()}`, name: place.name, address: place.address, location: place.location, kind: 'favourite', ts: Date.now(), label: name.trim() || undefined, icon });
    onClose();
  };
  return createPortal(
    <div className="tsheet-dim" onClick={onClose}>
      <div className="tsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Add a shortcut">
        <div className="tsheet-grab" />
        <div className="tsheet-title">Add a <b>shortcut</b></div>
        {!place ? (
          <SearchBox bias={bias} placeholder="Search a place (mechanic, friend, café…)" onPick={(p) => { setPlace(p); setName(p.name.split(',')[0]); }} />
        ) : (
          <button className="as-picked press" onClick={() => setPlace(null)}>
            <Icon name="pin" size={18} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1 text-left"><b className="block truncate">{place.name}</b><span className="block truncate text-[11.5px] text-muted">{place.address}</span></span>
            <span className="text-[12px] font-semibold text-muted">Change</span>
          </button>
        )}
        <div className="as-cap">Icon</div>
        <div className="as-icons">
          {ICONS.map((ic) => <button key={ic} className={`as-ic press ${icon === ic ? 'on' : ''}`} onClick={() => setIcon(ic)} aria-label={`Icon ${ic}`} aria-pressed={icon === ic}><Icon name={ic} size={20} /></button>)}
        </div>
        <label className="as-name"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="My mechanic" maxLength={24} /></label>
        <button className="gobtn press mt-3 w-full disabled:opacity-40" disabled={!place} onClick={save}>Add to my icons</button>
      </div>
    </div>, document.body);
}
