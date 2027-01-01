import { describe, it, expect } from 'vitest';
import { expiryState, needsAttention } from '../src/lib/data/vault';
import type { VaultDoc } from '../src/lib/data/types';

const today = new Date(2027, 0, 1, 15, 0, 0);
const doc = (expires?: string): VaultDoc => ({ id: expires ?? 'x', kind: 'insurance', title: 'Insurance', fileIds: [], expires, createdAt: 0 });
describe('expiryState', () => {
  it('no date', () => expect(expiryState(undefined, today).status).toBe('none'));
  it('expired yesterday', () => expect(expiryState('2026-12-31', today)).toEqual({ status: 'expired', days: -1 }));
  it('today is still valid, flagged soon', () => expect(expiryState('2027-01-01', today)).toEqual({ status: 'soon', days: 0 }));
  it('30 days is soon, 31 is ok', () => { expect(expiryState('2027-01-31', today).status).toBe('soon'); expect(expiryState('2027-02-01', today).status).toBe('ok'); });
  it('needsAttention picks expired and soon only', () => expect(needsAttention([doc('2026-12-01'), doc('2027-01-10'), doc('2028-01-01'), doc()], today).length).toBe(2));
});
