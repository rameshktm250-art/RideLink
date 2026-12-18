/**
 * Music on the map: the rider picks a music app (only installed ones are listed).
 * Apple Music: song, cover and controls right on the map (iOS allows this for Apple Music).
 * Spotify / YouTube Music: a button that opens the app (their controls need their own SDK / partner deal).
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { create } from 'zustand';

export type MusicApp = 'apple' | 'spotify' | 'youtubeMusic';
const ANDROID = Capacitor.getPlatform() === 'android';
export const MUSIC_APPS: { id: MusicApp; name: string; controls: boolean; note: string }[] = [
  ANDROID ? { id: 'apple', name: 'Now playing · any app', controls: true, note: 'YouTube Music, Spotify or any player: play, pause, skip and song name right here' }
    : { id: 'apple', name: 'Apple Music', controls: true, note: 'Play, pause, skip and song name right here' },
  { id: 'spotify', name: 'Spotify', controls: false, note: ANDROID ? 'Opens Spotify · pick “Now playing” to control it from here' : 'Opens Spotify · controls here need a Spotify developer key' },
  { id: 'youtubeMusic', name: 'YouTube Music', controls: false, note: ANDROID ? 'Opens the app · pick “Now playing” to control it from here' : 'Opens the app · YouTube allows no controls from other apps' },
];

interface AppleState { access: 'granted' | 'denied' | 'prompt'; playing: boolean; title?: string; artist?: string; art?: string }
interface Plugin {
  installed(): Promise<Record<MusicApp, boolean>>;
  appleState(): Promise<AppleState>;
  requestApple(): Promise<AppleState>;
  appleControl(o: { action: 'play' | 'pause' | 'next' | 'prev' }): Promise<AppleState>;
  openApp(o: { app: MusicApp }): Promise<{ opened: boolean }>;
  otherAudio(): Promise<{ playing: boolean }>;
  addListener(e: 'apple', f: (s: AppleState) => void): Promise<PluginListenerHandle>;
}
const MC = registerPlugin<Plugin>('MusicControl');
const native = () => Capacitor.isNativePlatform();

const KEY = 'rl.music';
interface Music {
  app: MusicApp | null;
  installed: Partial<Record<MusicApp, boolean>>;
  /** the bar at the top of the map is open (else just the round button) */
  barOpen: boolean;
  apple: AppleState;
  pickerOpen: boolean;
  /** a song is playing in any music app (the music button only shows then) */
  playing: boolean;
  set(p: Partial<Music>): void;
}
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } })();
export const useMusic = create<Music>((set) => ({
  app: saved.app ?? null, barOpen: false, installed: {}, apple: { access: 'prompt', playing: false }, pickerOpen: false, playing: false,
  set: (p) => set(p),
}));
useMusic.subscribe((m) => { try { localStorage.setItem(KEY, JSON.stringify({ app: m.app })); } catch { /* */ } });

let started = false;
export async function startMusic() {
  if (started) return; started = true;
  if (!native()) { useMusic.setState({ installed: { apple: true, spotify: true, youtubeMusic: true } }); return; }
  watchPlaying();
  try { useMusic.setState({ installed: await MC.installed() }); } catch { /* old app build without the plugin */ }
  if (useMusic.getState().app === 'apple') void refreshApple();
  try { await MC.addListener('apple', (a) => useMusic.setState({ apple: a })); } catch { /* */ }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { void MC.installed().then((i) => useMusic.setState({ installed: i })).catch(() => {}); if (useMusic.getState().app === 'apple') void refreshApple(); } });
}
/** Watch whether music is playing (every 3 s while Gen3 Connect is on screen) */
function watchPlaying() {
  const check = async () => {
    if (document.hidden) return;
    let any = false;
    try { any = (await MC.otherAudio()).playing; } catch { /* older build */ }
    const apple = useMusic.getState().apple.playing;
    const playing = any || apple;
    if (playing !== useMusic.getState().playing) useMusic.setState({ playing, ...(playing ? {} : { barOpen: false }) });
  };
  void check(); setInterval(check, 3000);
}
export async function refreshApple() { if (!native()) return; try { useMusic.setState({ apple: await MC.appleState() }); } catch { /* */ } }

export async function pickApp(app: MusicApp) {
  useMusic.setState({ app, pickerOpen: false });
  if (app === 'apple' && native()) { try { useMusic.setState({ apple: await MC.requestApple() }); } catch { /* */ } }
}
export async function control(action: 'play' | 'pause' | 'next' | 'prev') {
  const app = useMusic.getState().app;
  if (app !== 'apple') return openApp();
  if (!native()) { useMusic.setState((m) => ({ apple: { ...m.apple, playing: action === 'play' ? true : action === 'pause' ? false : m.apple.playing } })); return; }
  try { useMusic.setState({ apple: await MC.appleControl({ action }) }); } catch { void openApp(); }
}
export async function openApp() {
  const app = useMusic.getState().app;
  if (!app) { useMusic.setState({ pickerOpen: true }); return; }
  if (native()) { try { await MC.openApp({ app }); } catch { /* */ } }
}
