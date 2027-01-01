import { Capacitor } from '@capacitor/core';

/**
 * Share text: native iOS share sheet in the app, Web Share in browsers, clipboard as last resort.
 * Returns what happened so the UI can tell the rider.
 */
export async function shareText(text: string, title = 'Gen3 Connect'): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  try {
    if (Capacitor.isNativePlatform()) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, dialogTitle: title });
      return 'shared';
    }
    if (navigator.share) { await navigator.share({ title, text }); return 'shared'; }
  } catch (e: any) {
    if (/cancel|abort/i.test(String(e?.message ?? e?.name ?? ''))) return 'cancelled';
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

/** Share a file: the iOS / Android share sheet in the app, a download in a browser. */
export async function shareFile(name: string, data: string, mime: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  try {
    if (Capacitor.isNativePlatform()) {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      const f = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: name, url: f.uri, dialogTitle: name });
      return 'shared';
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: mime })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return 'downloaded';
  } catch (e: any) {
    return /cancel|abort/i.test(String(e?.message ?? e?.name ?? '')) ? 'cancelled' : 'failed';
  }
}
