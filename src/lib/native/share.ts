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
