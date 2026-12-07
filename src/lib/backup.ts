import { Capacitor } from '@capacitor/core';

/**
 * Backup & restore of everything saved on this phone (profiles, bikes, places, timeline, settings…).
 * The backup is one JSON file you save to iCloud Drive via the Files app and can restore later or on a new phone.
 * Dashboard (TFT) pairing keys are deliberately NOT included: they belong to this phone + bike.
 */
const SKIP = /^rl\.(bccu|build4Keys|autoDash|knownBikes|liveEngine|extraServices|namePrefixes|showAll|greetName|appliedBuild|map3d|crash)/;
const keep = (k: string) => k.startsWith('rl.') && !SKIP.test(k);

export function makeBackup(): { file: string; json: string; count: number } {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (keep(k)) data[k] = localStorage.getItem(k)!; }
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { file: `Gen3Connect-backup-${stamp}.json`, json: JSON.stringify({ app: 'Gen3 Connect', v: 1, at: d.toISOString(), data }, null, 1), count: Object.keys(data).length };
}

/** opens the iOS share sheet with the backup file: pick "Save to Files" → iCloud Drive */
export async function saveBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const b = makeBackup();
  localStorage.setItem('rl.lastBackupAt', String(Date.now()));
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const w = await Filesystem.writeFile({ path: b.file, data: b.json, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try { await Share.share({ title: 'Gen3 Connect backup', files: [w.uri] }); return 'shared'; } catch { return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([b.json], { type: 'application/json' })); a.download = b.file; a.click();
  return 'downloaded';
}

export async function restoreBackup(file: File): Promise<number> {
  const j = JSON.parse(await file.text());
  if (j?.app !== 'Gen3 Connect' && j?.app !== 'RideLink' || typeof j.data !== 'object') throw new Error('This is not a Gen3 Connect backup file.');
  let n = 0;
  for (const [k, v] of Object.entries(j.data)) if (keep(k) && typeof v === 'string') { localStorage.setItem(k, v); n++; }
  return n;
}
export const lastBackupAt = () => Number(localStorage.getItem('rl.lastBackupAt') ?? 0);
