import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { create } from 'zustand';

/**
 * In-app updates (no PC): each GitHub build also publishes `web-bundle.zip` + `version.json`.
 * The app downloads the newer bundle and switches to it. If a build changes the native part
 * (icon, permissions, plugins), version.json says so and the app tells you to reinstall with Sideloadly.
 * The 7-day free Apple ID signing limit is NOT changed by this.
 */
export const REPO = 'rameshktm250-art/RideLink';
/** web bundle build number baked in at build time (CI run number) */
export const WEB_BUILD = Number(import.meta.env.VITE_BUILD ?? 0) || 0;
/** bump when a build needs a new IPA (native plugins, icon, permissions) */
export const NATIVE_LEVEL = 5; // 4: Live Activity widget + plugin (build 56)

export interface Remote { build: number; nativeLevel: number; notes: string; bundleUrl: string; ipaUrl: string; apkUrl?: string; publishedAt: string; checksum: string }
type Status = 'idle' | 'checking' | 'latest' | 'available' | 'needs-reinstall' | 'downloading' | 'ready' | 'error';
export const useUpdates = create<{ status: Status; remote?: Remote; error?: string; progress: number; current: number; checkedAt?: number }>(() => ({ status: 'idle', progress: 0, current: WEB_BUILD }));

const native = () => Capacitor.isNativePlatform();
const AUTO_KEY = 'rl.autoUpdateCheck';
export const autoCheckOn = () => localStorage.getItem(AUTO_KEY) !== '0';
export const setAutoCheck = (on: boolean) => localStorage.setItem(AUTO_KEY, on ? '1' : '0');

/** which native level this installed IPA has (CFBundleShortVersionString is set to 1.<level> by CI) */
async function installedNativeLevel(): Promise<number> {
  if (!native()) return NATIVE_LEVEL;
  try { const v = (await CapacitorUpdater.getBuiltinVersion()).version; const n = Number(String(v).split('.')[1]); return Number.isFinite(n) && n > 0 ? n : 1; } catch { return 1; }
}

async function getJson(url: string): Promise<any> {
  if (native()) { const r = await CapacitorHttp.get({ url, headers: { Accept: 'application/vnd.github+json' } }); if (r.status >= 400) throw new Error(`GitHub ${r.status}`); return typeof r.data === 'string' ? JSON.parse(r.data) : r.data; }
  const r = await fetch(url); if (!r.ok) throw new Error(`GitHub ${r.status}`); return r.json();
}

export async function checkForUpdate(): Promise<void> {
  useUpdates.setState({ status: 'checking', error: undefined });
  try {
    const list: any[] = await getJson(`https://api.github.com/repos/${REPO}/releases?per_page=20`);
    // Android has its own update packages (built without the owner's Google key); iPhone keeps using web-bundle.zip
    const android = Capacitor.getPlatform() === 'android';
    const BUNDLE = android ? 'web-bundle-android.zip' : 'web-bundle.zip', META = android ? 'version-android.json' : 'version.json';
    const rel = list.filter((r) => r.assets?.some((a: any) => a.name === BUNDLE)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
    if (!rel) { useUpdates.setState({ status: 'latest', checkedAt: Date.now() }); return; }
    const asset = (n: string) => rel.assets.find((a: any) => a.name === n)?.browser_download_url as string;
    let meta: any = {};
    try { meta = await getJson(asset(META)); } catch { /* older release */ }
    const remote: Remote = {
      build: Number(meta.build ?? String(rel.tag_name).replace(/\D/g, '')) || 0,
      nativeLevel: Number(meta.nativeLevel ?? 1),
      notes: String(meta.notes ?? rel.body ?? '').slice(0, 600),
      checksum: String(meta.checksum ?? ''),
      bundleUrl: asset(BUNDLE), ipaUrl: asset('RideLink-unsigned.ipa') ?? asset('Gen3Connect-unsigned.ipa'), publishedAt: rel.published_at ?? rel.created_at,
    };
    // Android: the APK sits in the same android-build-N release
    if (android) remote.apkUrl = rel.assets.find((a: any) => a.name === 'Gen3-Connect.apk')?.browser_download_url ?? rel.assets.find((a: any) => a.name.endsWith('.apk'))?.browser_download_url;
    const current = Math.max(WEB_BUILD, Number(localStorage.getItem('rl.appliedBuild') ?? 0));
    const status: Status = remote.build <= current ? 'latest' : remote.nativeLevel > (await installedNativeLevel()) ? 'needs-reinstall' : 'available';
    useUpdates.setState({ status, remote, current, checkedAt: Date.now() });
  } catch (e: any) {
    useUpdates.setState({ status: 'error', error: navigator.onLine === false ? 'No internet' : String(e?.message ?? e), checkedAt: Date.now() });
  }
}

export async function applyUpdate(): Promise<void> {
  const r = useUpdates.getState().remote;
  if (!r || !native()) return;
  useUpdates.setState({ status: 'downloading', progress: 0 });
  const sub = await CapacitorUpdater.addListener('download', (e: any) => useUpdates.setState({ progress: Number(e?.percent ?? 0) }));
  try {
    if (!r.checksum) throw new Error('This update was published before in-app updates were finished. Check again after the next build.');
    const b = await CapacitorUpdater.download({ url: r.bundleUrl, version: `${NATIVE_LEVEL}.0.${r.build}`, checksum: r.checksum });
    localStorage.setItem('rl.appliedBuild', String(r.build));
    useUpdates.setState({ status: 'ready', progress: 100 });
    await CapacitorUpdater.set({ id: b.id }); // reloads into the new version
  } catch (e: any) {
    useUpdates.setState({ status: 'error', error: String(e?.message ?? e) });
  } finally { void sub.remove(); }
}

/** go back to the version that came with the installed app */
export async function resetToInstalled() {
  if (!native()) return;
  localStorage.removeItem('rl.appliedBuild');
  await CapacitorUpdater.reset({ toLastSuccessful: false });
}

/** call once at start: tells the updater this version works (otherwise it rolls back). No pop-ups: checking happens only in App updates. */
export async function startUpdates() {
  if (!native()) return;
  try { await CapacitorUpdater.notifyAppReady(); } catch { /* plugin missing on old installs */ }
}
