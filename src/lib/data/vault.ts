import type { DocKind, VaultDoc } from './types';

export const DOC_KINDS: { k: DocKind; label: string; hint: string }[] = [
  { k: 'registration', label: 'Registration (CR)', hint: 'Certificate of Registration' },
  { k: 'licence', label: 'Driving licence', hint: 'Rider licence, both sides' },
  { k: 'insurance', label: 'Insurance', hint: 'Insurance certificate' },
  { k: 'revenue', label: 'Revenue licence', hint: 'Annual revenue licence' },
  { k: 'other', label: 'Other', hint: 'Emission test, warranty, receipt…' },
];

export type ExpiryState = { status: 'none' | 'ok' | 'soon' | 'expired'; days?: number };
/** soon = within 30 days */
export function expiryState(expires: string | undefined, today = new Date()): ExpiryState {
  if (!expires) return { status: 'none' };
  const t = new Date(`${expires}T00:00:00`).getTime();
  if (Number.isNaN(t)) return { status: 'none' };
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const days = Math.round((t - start) / 864e5);
  return { status: days < 0 ? 'expired' : days <= 30 ? 'soon' : 'ok', days };
}
export const needsAttention = (docs: VaultDoc[], today = new Date()) => docs.filter((d) => { const s = expiryState(d.expires, today).status; return s === 'expired' || s === 'soon'; });
