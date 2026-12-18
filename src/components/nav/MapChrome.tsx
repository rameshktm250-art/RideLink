/** Waze-inspired map chrome (Dec 2026 mockups): music, profile, North, sound, turn banner, From/To card. */
import { useEffect, useRef, useState } from 'react';
import { isAndroid } from '../../lib/native/platform';
import type React from 'react';
import { createPortal } from 'react-dom';
import { DragSheet } from '../DragSheet';
import type { Maneuver } from '../../lib/nav/types';
import type { LatLng } from '../../lib/geo';
import { haversine } from '../../lib/geo';
import { ManeuverIcon } from '../ManeuverIcon';
import { Icon } from '../Icon';
import { Avatar, useActiveRider } from '../Riders';
import { useNav } from '../../state/nav';
import { useConnectivity } from '../../lib/native/connectivity';
import { useSettings } from '../../state/settings';
import { formatDistance, type Units } from '../../lib/format';
import { streetOf } from './FloatCards';
import { MUSIC_APPS, control, openApp, pickApp, startMusic, useMusic, type MusicApp } from '../../lib/music/music';

// ───────────── small round buttons ─────────────
export function ProfileFab({ onOpen }: { onOpen: () => void }) {
  const { rider } = useActiveRider();
  const fix = useNav((n) => n.fixQuality);
  const online = useConnectivity((c) => c.online);
  const dot = fix === 'precise' && online ? '#22c55e' : fix === 'none' ? '#a1a1aa' : '#f59e0b';
  return (
    <button className="pfab press pointer-events-auto" onClick={onOpen} aria-label="Your profile and menu">
      <span><Avatar r={rider} size={46} /></span>
      <span className="pdot" style={{ background: dot }} />
    </button>
  );
}

/** North needle; turns with the map while riding (course-up). Tap = back to my location. */
export function NorthFab({ rotateDeg = 0, onClick }: { rotateDeg?: number; onClick: () => void }) {
  return (
    <button className="wfab press pointer-events-auto" onClick={onClick} aria-label="North up / my location">
      <svg width="28" height="28" viewBox="0 0 24 24" style={{ transform: `rotate(${-rotateDeg}deg)`, transition: 'transform .4s ease' }}>
        <path d="M12 2.5l4.6 9.5H7.4z" fill="#ef4444" />
        <text x="12" y="21.5" textAnchor="middle" className="north-n" fill="currentColor">N</text>
      </svg>
    </button>
  );
}

export const MusicGlyph = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--accent)" /><path d="M10 7.5v7.2a2.2 2.2 0 11-1.4-2V8.6l6.4-1.6v6.4a2.2 2.2 0 11-1.4-2V8.8z" fill="#111" /></svg>
);

export function MusicFab() {
  const m = useMusic();
  useEffect(() => { void startMusic(); }, []);
  // first tap: pick your music app. Then: Apple Music plays / pauses right here; other apps open. Hold to change app.
  const tap = () => musicTap();
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  return (
    <button className={`wfab press pointer-events-auto ${m.app === 'apple' && m.apple.playing ? 'on' : ''}`} onClick={tap}
      onPointerDown={() => { hold.current = setTimeout(() => { hold.current = undefined; m.set({ pickerOpen: true }); }, 600); }}
      onPointerUp={(e) => { if (hold.current) clearTimeout(hold.current); else e.preventDefault(); }} onPointerLeave={() => hold.current && clearTimeout(hold.current)} onContextMenu={(e) => { e.preventDefault(); m.set({ pickerOpen: true }); }} aria-label="Music">
      <MusicGlyph />
    </button>
  );
}

export function SoundFab() {
  const voice = useSettings((s) => s.voice);
  const set = useSettings((s) => s.set);
  return (
    <button className="wfab press pointer-events-auto" onClick={() => set('voice', !voice)} aria-label={voice ? 'Mute voice directions' : 'Turn voice directions on'} aria-pressed={voice}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 9v6h4l5 4V5L8 9z" />
        {voice ? <path d="M16 9.5a4 4 0 010 5M18.5 7a7.5 7.5 0 010 10" /> : <path d="M17 9l5 6M22 9l-5 6" />}
      </svg>
    </button>
  );
}

// ───────────── music ─────────────
export function AppIcon({ app, size = 30 }: { app: MusicApp; size?: number }) {
  if (app === 'apple') return <span className="grid shrink-0 place-items-center rounded-[8px] text-white" style={{ width: size, height: size, background: 'linear-gradient(#fb5c74,#fa233b)', fontSize: size * 0.55 }}>♫</span>;
  if (app === 'spotify') return (
    <span className="grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, background: '#1ed760' }}>
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round"><path d="M5 9c5-1.6 10-1 14 1.2M6 13c4-1.2 8-.8 11 1M7 16.6c3-.8 6-.5 8.5.8" /></svg>
    </span>
  );
  return (
    <span className="grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, background: '#ff0000' }}>
      <span className="grid place-items-center rounded-full border-2 border-white" style={{ width: size * 0.6, height: size * 0.6 }}><span style={{ width: 0, height: 0, borderTop: `${size * 0.12}px solid transparent`, borderBottom: `${size * 0.12}px solid transparent`, borderLeft: `${size * 0.2}px solid #fff`, marginLeft: 2 }} /></span>
    </span>
  );
}

/** One-row player at the top of the map. ▴ folds it back into the round music button. */
export function MusicBar() {
  const m = useMusic();
  if (!m.app || !m.barOpen) return null;
  const info = MUSIC_APPS.find((a) => a.id === m.app)!;
  const apple = m.app === 'apple';
  const a = m.apple;
  const needAccess = apple && a.access !== 'granted';
  return (
    <div className="music-bar slide-down pointer-events-auto">
      <button className="art press" style={a.art && apple ? { backgroundImage: `url(${a.art})` } : undefined} onClick={() => void openApp()} aria-label={`Open ${info.name}`}>
        {!(a.art && apple) && <AppIcon app={m.app} size={30} />}
      </button>
      <button className="min-w-0 flex-1 text-left" onClick={() => (needAccess ? void pickApp('apple') : void openApp())}>
        <div className="truncate text-[14px] font-bold">{apple ? (needAccess ? 'Allow Apple Music' : a.title || 'Nothing playing') : `Open ${info.name}`}</div>
        <div className="flex items-center gap-1.5 truncate text-[11.5px] opacity-65">
          {apple ? (needAccess ? 'Tap to let Gen3 Connect show the song' : <>{a.artist ? `${a.artist} · ` : ''}Apple Music</>) : info.note.split(' · ')[0]}
        </div>
      </button>
      {apple && !needAccess ? (
        <div className="flex items-center gap-3.5">
          <button className="press" onClick={() => void control('prev')} aria-label="Previous"><Icon name="skipBack" size={20} /></button>
          <button className="play press" onClick={() => void control(a.playing ? 'pause' : 'play')} aria-label={a.playing ? 'Pause' : 'Play'}>
            {a.playing ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg> : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: 2 }}><path d="M6 4l14 8-14 8z" /></svg>}
          </button>
          <button className="press" onClick={() => void control('next')} aria-label="Next"><Icon name="skipForward" size={20} /></button>
        </div>
      ) : (
        <button className="press rounded-full bg-white/10 px-3 py-1.5 text-[12px] font-semibold" onClick={() => m.set({ pickerOpen: true })}>Music apps</button>
      )}
      <button className="press -mr-1 px-1 opacity-60" onClick={() => m.set({ barOpen: false })} aria-label="Hide music bar"><Icon name="chevronUp" size={18} /></button>
    </div>
  );
}

/** Bottom sheet: pick the music app. Only apps installed on this phone are listed. */
export function MusicPicker() {
  const m = useMusic();
  useEffect(() => { void startMusic(); }, []);
  if (!m.pickerOpen) return null;
  const apps = MUSIC_APPS.filter((a) => m.installed[a.id]);
  return createPortal(
    <div className="bp-wrap" style={{ zIndex: 3000 }} onClick={() => m.set({ pickerOpen: false })}>
      <div className="bp-sheet sheet-up px-[18px] pb-[calc(var(--safe-area-inset-bottom, env(safe-area-inset-bottom))+16px)]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Music app">
        <div className="grab-bar" />
        <div className="pb-2.5 pt-1 text-[15px] font-bold">Music app</div>
        {apps.map((a) => (
          <button key={a.id} className="press flex w-full items-center gap-3 py-2 text-left" onClick={() => void pickApp(a.id)}>
            <AppIcon app={a.id} />
            <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{a.name}</span><span className="block text-[11px] text-muted">{a.note}</span></span>
            <span className={`om-radio ${m.app === a.id ? '!border-[6px] !border-accent' : ''}`} />
          </button>
        ))}
        {!apps.length && <div className="py-3 text-[13px] text-muted">No Apple Music, Spotify or YouTube Music app found on this phone.</div>}
        <div className="pt-1 text-[11px] text-muted">Only music apps installed on this phone are listed. Hold the music button to change.</div>
      </div>
    </div>,
    document.body,
  );
}

// ───────────── where am I: street name pill ─────────────
/** Street you're on: from the route while navigating, otherwise looked up now and then (online only). */
export function useCurrentStreet(pos: LatLng | null, fromRoute?: string): string {
  const [name, setName] = useState('');
  const last = useRef<{ at: number; p: LatLng } | null>(null);
  useEffect(() => {
    if (fromRoute || !pos || navigator.onLine === false) return;
    const l = last.current;
    if (l && Date.now() - l.at < 25000 && haversine(l.p, pos) < 120) return;
    last.current = { at: Date.now(), p: pos };
    let dead = false;
    void import('../../lib/maps/osm').then(({ photonReverse }) => photonReverse(pos)).then((pl) => {
      if (dead || !pl) return;
      const street = (pl.address.split(',')[0] || pl.name || '').trim();
      setName(/\d/.test(street.slice(0, 2)) ? street.replace(/^\d+[\w/-]*\s+/, '') : street);
    }).catch(() => {});
    return () => { dead = true; };
  }, [pos?.lat, pos?.lng, fromRoute]); // eslint-disable-line
  return fromRoute || name;
}

// ───────────── navigation banner ─────────────
export function WazeBanner({ maneuver, distanceM, instruction, road, rerouting, then, thenGapM, units, onDash }: {
  maneuver: Maneuver; distanceM: number; instruction: string; road?: string; rerouting: boolean; then?: Maneuver; thenGapM?: number; units: Units; onDash: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setH(el.offsetHeight)); ro.observe(el); return () => ro.disconnect(); }, []);
  const showThen = !!then && thenGapM != null && thenGapM < 500 && !rerouting;
  return (
    <>
      <div ref={ref} className={`wbanner pointer-events-auto ${rerouting ? 'rerouting' : ''}`} role="status" aria-live="polite">
        <ManeuverIcon m={rerouting ? 'STRAIGHT' : maneuver} size={56} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="d">{rerouting ? 'Rerouting…' : formatDistance(distanceM, units)}</div>
          <div className="r">{rerouting ? 'Finding a motorcycle route' : streetOf(road, instruction)}</div>
        </div>
        {onDash && <span className="dash-tag" title="Shown on your dashboard"><Icon name="bluetooth" size={11} />TFT</span>}
      </div>
      {showThen && <div className="wthen pop" style={{ top: h }}><b>then</b><ManeuverIcon m={then!} size={22} /><span className="text-[12px] opacity-60">{formatDistance(thenGapM!, units)}</span></div>}
    </>
  );
}
export const useBannerHeight = () => {
  const [h, setH] = useState(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => { const el = document.querySelector('.wbanner') as HTMLElement | null; const t = document.querySelector('.wthen') as HTMLElement | null; setH((el?.offsetHeight ?? 0) + (t ? t.offsetHeight : 0)); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return h;
};

// ───────────── route preview: From / To ─────────────
export function FromToCard({ to, onBack, onTo, onAddStop }: { to: string; onBack: () => void; onTo: () => void; onAddStop: () => void }) {
  return (
    <div className="ft-card pointer-events-auto">
      <button className="press grid h-10 w-9 place-items-center" onClick={onBack} aria-label="Back"><Icon name="chevronLeft" size={24} /></button>
      <div className="ft-fields">
        <div className="ft-row"><span className="h-[14px] w-[14px] shrink-0 rounded-full border-[4px] border-muted" />Your location</div>
        <div className="ml-6 h-px bg-line" />
        <button className="ft-row press" onClick={onTo}><Icon name="pin" size={16} className="shrink-0 text-accent" /><span className="truncate">{to}</span></button>
      </div>
      <button className="press grid h-10 w-10 place-items-center" onClick={onAddStop} aria-label="Add a stop">
        <Icon name="plus" size={22} />
      </button>
    </div>
  );
}

export const kmAway = (a: LatLng | null, b: LatLng, u: Units) => (a ? formatDistance(haversine(a, b), u) : '');

// ───────────── map switch: Free (OpenStreetMap) ⇄ Google, during navigation ─────────────
export function MapSwitch({ google, onSwitch }: { google: boolean; onSwitch: () => void }) {
  return (
    <button className="map-switch press pointer-events-auto" onClick={onSwitch} aria-label={google ? 'Switch to the free map' : 'Switch to Google maps'}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></svg>
      <span className={`ms-tag ${google ? 'g' : ''}`}>{google ? 'GOOGLE' : 'FREE'}</span>
      <span className="ms-swap">⇄</span>
    </button>
  );
}

// ───────────── home map: compact floating menus (Dec 2026 mockup) ─────────────
/** One round button that opens a short list of round buttons with labels (up or down). Tap outside to close. */
export function FloatMenu({ open, onOpen, icon, label, items, dir, accent, style, ring }: {
  open: boolean; onOpen: (o: boolean) => void; icon: React.ReactNode; label: string; dir: 'up' | 'down'; accent?: boolean;
  /** progress ring around the button (0–1), e.g. an offline map downloading; 1 = done (glows); -1 = stopped / needs a look (amber) */
  ring?: number | null;
  items: { key: string; label: string; icon: React.ReactNode; on?: boolean; onClick: () => void }[];
  style: React.CSSProperties;
}) {
  return (
    <>
      {open && <div className="fm-dim" onClick={() => onOpen(false)} />}
      <div className={`fm ${dir}`} style={style}>
        {open && items.map((it, i) => (
          <button key={it.key} className="fm-item pop press" style={{ animationDelay: `${i * 30}ms` }} onClick={() => { onOpen(false); it.onClick(); }} aria-label={it.label}>
            <span className="fm-lbl">{it.label}</span>
            <span className={`fm-ic ${it.on ? 'on' : ''}`}>{it.icon}</span>
          </button>
        ))}
        <button className={`fm-btn press relative ${accent ? 'acc' : ''} ${open ? 'open' : ''}`} onClick={() => onOpen(!open)} aria-expanded={open} aria-label={open ? `Close ${label}` : ring != null ? `${label}, offline map ${ring < 0 ? 'stopped' : ring >= 1 ? 'ready' : `${Math.floor(ring * 100)}%`}` : label}>
          {open ? <Icon name="close" size={21} /> : icon}
          {ring != null && !open && (
            <svg className={`fm-ring ${ring < 0 ? 'warn' : ring >= 1 ? 'done' : ''}`} viewBox="0 0 54 54" aria-hidden>
              <circle cx="27" cy="27" r="25" className="track" />
              <circle cx="27" cy="27" r="25" className="bar" style={{ strokeDashoffset: ring < 0 ? 0 : 157.1 * (1 - Math.min(1, Math.max(0.02, ring))) }} />
            </svg>
          )}
        </button>
      </div>
    </>
  );
}

/** The music button: first time pick an app, after that open the floating mini player (stays in Gen3 Connect). */
export function musicTap() {
  void startMusic();
  const m = useMusic.getState();
  if (!m.app) m.set({ pickerOpen: true });
  else m.set({ barOpen: !m.barOpen });
}

/** Compact floating mini player: cover, song, artist, previous / play-pause / next. Never opens the music app. */
export function MusicMini({ style }: { style: React.CSSProperties }) {
  const m = useMusic();
  useEffect(() => { void startMusic(); }, []);
  useEffect(() => { if (m.barOpen && m.app === 'apple' && m.apple.access !== 'granted') void pickApp('apple'); }, [m.barOpen, m.app]); // eslint-disable-line
  if (!m.app || !m.barOpen) return null;
  const info = MUSIC_APPS.find((a) => a.id === m.app)!;
  const apple = m.app === 'apple';
  const a = m.apple;
  const ok = apple && a.access === 'granted';
  return (
    <div className="mm pop" style={style} role="dialog" aria-label="Music">
      <div className="mm-art" style={ok && a.art ? { backgroundImage: `url(${a.art})` } : undefined}>{!(ok && a.art) && <AppIcon app={m.app} size={26} />}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-bold">{ok ? a.title || 'Nothing playing' : apple ? (isAndroid ? 'Allow music controls' : 'Allow Apple Music') : info.name}</div>
        <div className="truncate text-[11px] opacity-60">{ok ? a.artist || (a as any).appName || (isAndroid ? 'Now playing' : 'Apple Music') : apple ? (isAndroid ? 'Tap play, then turn on Gen3 Connect' : 'Tap play to allow') : isAndroid ? 'Tap the music icon and pick “Now playing” for controls' : 'iPhone allows controls for Apple Music only'}</div>
      </div>
      {ok || apple ? (
        <div className="mm-ctl">
          <button className="press" onClick={() => void control('prev')} aria-label="Previous"><Icon name="skipBack" size={18} /></button>
          <button className="mm-play press" onClick={() => (ok ? void control(a.playing ? 'pause' : 'play') : void pickApp('apple'))} aria-label={a.playing ? 'Pause' : 'Play'}>
            {a.playing ? <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg> : <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: 2 }}><path d="M6 4l14 8-14 8z" /></svg>}
          </button>
          <button className="press" onClick={() => void control('next')} aria-label="Next"><Icon name="skipForward" size={18} /></button>
        </div>
      ) : (
        <button className="press rounded-full bg-white/12 px-3 py-1.5 text-[12px] font-semibold" onClick={() => void openApp()}>Open</button>
      )}
      <button className="press -mr-1 px-1 opacity-60" onClick={() => m.set({ barOpen: false })} onContextMenu={(e) => { e.preventDefault(); m.set({ pickerOpen: true }); }} aria-label="Close music"><Icon name="close" size={16} /></button>
    </div>
  );
}

/**
 * Appears by itself only while a song is playing: a small round button with moving orange bars.
 * Tap it for the compact player; the player tucks itself away again after a few seconds.
 */
export function MusicBubble() {
  const m = useMusic();
  useEffect(() => { void startMusic(); }, []);
  useEffect(() => {
    if (!m.barOpen) return;
    const t = setTimeout(() => useMusic.setState({ barOpen: false }), 7000);
    return () => clearTimeout(t);
  }, [m.barOpen, m.apple.title, m.apple.playing]);
  if (!m.playing) return null;
  return (
    <button className={`mb-fab pop press pointer-events-auto ${m.barOpen ? 'on' : ''}`} onClick={() => (m.app ? m.set({ barOpen: !m.barOpen }) : m.set({ pickerOpen: true }))} aria-label="Music playing: show controls" aria-expanded={m.barOpen}>
      <span className="eq"><i /><i /><i /></span>
    </button>
  );
}

/** ••• button. Ring: orange while an offline map downloads, green when an offline area is ready, amber if a download stopped. */
export function DotsFab({ onClick, ring, ready, style, label = 'Map tools' }: { onClick: () => void; ring?: number | null; ready?: boolean; style: React.CSSProperties; label?: string }) {
  const warn = ring != null && ring < 0;
  const full = ring == null && ready;
  const val = warn ? 1 : ring != null ? Math.min(1, Math.max(0.02, ring)) : full ? 1 : 0;
  return (
    <button className="mfab press absolute z-20" style={style} onClick={onClick}
      aria-label={`${label}${ring != null && ring >= 0 && ring < 1 ? `, offline map ${Math.floor(ring * 100)}%` : full ? ', offline map ready' : warn ? ', offline download stopped' : ''}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      {(ring != null || full) && (
        <svg className={`fm-ring ${warn ? 'warn' : full ? 'ok' : ring! >= 1 ? 'done' : ''}`} viewBox="0 0 54 54" aria-hidden>
          <circle cx="27" cy="27" r="25" className="track" />
          <circle cx="27" cy="27" r="25" className="bar" style={{ strokeDashoffset: 157.1 * (1 - val) }} />
        </svg>
      )}
    </button>
  );
}

export type ToolTile = { key: string; label: string; sub?: string; icon: React.ReactNode; on?: boolean; onClick: () => void };
/** Half sheet with big tiles (2 per row): one tap each, easy with gloves. */
export function ToolsSheet({ open, onClose, title, accent, tiles }: { open: boolean; onClose: () => void; title: string; accent: string; tiles: ToolTile[] }) {
  if (!open) return null;
  return (
    <DragSheet onClose={onClose} label={`${title} ${accent}`}>
        <div className="tsheet-title">{title} <b>{accent}</b></div>
        <div className="tsheet-grid">
          {tiles.map((t, i) => (
            <button key={t.key} className={`tsheet-tile press ${t.on ? 'on' : ''}`} style={{ animationDelay: `${i * 25}ms` }} onClick={() => { onClose(); t.onClick(); }}>
              <span className="tsheet-ic">{t.icon}</span>
              <span className="tsheet-l">{t.label}</span>
              {t.sub && <span className="tsheet-s">{t.sub}</span>}
            </button>
          ))}
        </div>
    </DragSheet>
  );
}
