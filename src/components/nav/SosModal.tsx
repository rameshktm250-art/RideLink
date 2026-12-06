import { createPortal } from 'react-dom';
import { Icon } from '../Icon';
import type { LatLng } from '../../lib/geo';
import type { Rider } from '../../lib/data/types';

interface Contact { id: string; name: string; phone: string }

/** Emergency: Sri Lanka 119 (police emergency) and 1990 (Suwa Seriya free ambulance), plus share location. */
export function SosModal({ open, onClose, position, contacts, rider }: { open: boolean; onClose: () => void; position: LatLng | null; contacts: Contact[]; rider?: Rider }) {
  if (!open) return null;
  const link = position ? `https://maps.google.com/?q=${position.lat.toFixed(6)},${position.lng.toFixed(6)}` : '';
  const who = rider?.name ? ` This is ${rider.name}${rider.bloodGroup ? `, blood group ${rider.bloodGroup}` : ''}.` : '';
  const text = `EMERGENCY – I need help.${who} My location: ${link || 'unknown (no GPS fix)'}`;
  const all = [...(rider?.emergencyPhone ? [{ id: 'rider-ec', name: rider.emergencyName || 'emergency contact', phone: rider.emergencyPhone }] : []), ...contacts];
  const share = async () => { if (navigator.share) { try { await navigator.share({ text }); } catch { /* cancelled */ } } else await navigator.clipboard?.writeText(text); };
  return createPortal(
    <div className="backdrop grid place-items-end p-3 sm:place-items-center" onClick={onClose}>
      <div className="card modal w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Emergency">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-red-600 text-white"><Icon name="sos" /></span>
          <div><div className="display text-2xl leading-none">Emergency</div><div className="text-xs text-muted">Calls go through your phone. Free numbers in Sri Lanka.</div></div>
        </div>
        <a href="tel:1990" className="btn press w-full !min-h-14 !justify-start !bg-red-600 !text-white"><Icon name="phone" /> 1990 · Suwa Seriya ambulance</a>
        <a href="tel:119" className="btn press w-full !min-h-14 !justify-start"><Icon name="police" /> 119 · Police emergency</a>
        <button className="btn press w-full !justify-start" onClick={share}><Icon name="share" /> Share my location</button>
        {rider?.emergencyPhone && <a className="btn press w-full !justify-start" href={`tel:${rider.emergencyPhone}`}><Icon name="phone" /> Call {rider.emergencyName || 'emergency contact'}</a>}
        {all.map((c) => (
          <a key={c.id} className="btn press w-full !justify-start" href={`sms:${c.phone}?body=${encodeURIComponent(text)}`}><Icon name="phone" /> Text {c.name}</a>
        ))}
        {!all.length && <p className="text-xs text-muted">Add an emergency contact to your rider profile (Garage) to call or text them in one tap.</p>}
        <button className="btn w-full" onClick={onClose}>Close</button>
      </div>
    </div>
  , document.body);
}
