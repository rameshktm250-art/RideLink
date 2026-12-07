import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNav } from '../../state/nav';
import { useConnectivity, linkLevel, offlineLevel, gpsLevel, netQuality, type Level } from '../../lib/native/connectivity';

const COLOR: Record<string, string> = { active: '#22c55e', weak: '#f59e0b', standby: 'color-mix(in srgb, var(--fg) 45%, transparent)', off: '#ef4444', searching: '#f59e0b', denied: '#ef4444' };

// compact iOS-style glyphs (filled, 14 px)
const Gps = () => <path d="M20.5 3.5L3.6 10.6c-.8.3-.7 1.4.1 1.6l6.6 1.5 1.5 6.6c.2.8 1.3.9 1.6.1z" fill="currentColor" />;
const Bars = ({ bars }: { bars: number }) => <>{[0, 1, 2, 3].map((i) => <rect key={i} x={1 + i * 5.6} y={16 - i * 4} width="3.8" height={5 + i * 4} rx="1.2" fill="currentColor" opacity={i < bars ? 1 : 0.28} />)}</>;
const Wifi = ({ arcs }: { arcs: number }) => <>
  <path d="M12 19.5l2.6-3.2a4.2 4.2 0 00-5.2 0z" fill="currentColor" />
  <path d="M5.3 11.4a10.4 10.4 0 0113.4 0l-1.9 2.4a7.4 7.4 0 00-9.6 0z" fill="currentColor" opacity={arcs >= 2 ? 1 : 0.28} />
  <path d="M1.8 7.1a16 16 0 0120.4 0l-1.9 2.4a13 13 0 00-16.6 0z" fill="currentColor" opacity={arcs >= 3 ? 1 : 0.28} />
</>;
const OffMap = () => <><path d="M3 6.5l5.5-2.2 7 2.4L21 4.5v13l-5.5 2.2-7-2.4L3 19.5z" fill="currentColor" opacity=".3" /><path d="M12 7.5v7m-3-3l3 3 3-3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" /></>;

function Item({ label, level, words, children, tag }: { label: string; level: Level | 'searching' | 'denied'; words: string; children: React.ReactNode; tag?: string }) {
  const off = level === 'off' || level === 'denied';
  return (
    <span className={`status-item ${level} ${off ? 'is-off' : ''}`} style={{ color: COLOR[level] }} role="img" aria-label={`${label}: ${words}`} title={`${label}: ${words}`}>
      <svg width="13" height="13" viewBox="0 0 24 24">{children}</svg>
      {tag && <b className="status-tag">{tag}</b>}
    </span>
  );
}

/**
 * GPS · mobile data · Wi-Fi · offline map, each with its own live state.
 * green = in use and good, amber = weak, grey = available but not in use (standby), red/struck = unavailable.
 * Tap to see it in words.
 */
export function StatusStrip({ className = '', up = false }: { className?: string; up?: boolean }) {
  const position = useNav((n) => n.position), accuracy = useNav((n) => n.accuracy), gpsError = useNav((n) => n.gpsError), lastFixAt = useNav((n) => n.lastFixAt);
  const nav = { position, accuracy, gpsError, lastFixAt };
  const conn = useConnectivity();
  const [, tick] = useState(0);
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!open) return; const close = (e: Event) => { if (!btn.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', close); return () => document.removeEventListener('pointerdown', close); }, [open]);
  const r = open ? btn.current?.getBoundingClientRect() : null;
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 2000); return () => clearInterval(t); }, []);
  const now = Date.now();
  const g = gpsLevel(nav, now);
  const cell = linkLevel('cellular', conn, now), wifi = linkLevel('wifi', conn, now), off = offlineLevel(nav.position as any, conn, now);
  const q = netQuality(conn, now);
  const gpsWords = g === 'active' ? `locked, ±${Math.round(nav.accuracy ?? 0)} m` : g === 'weak' ? `weak signal (±${Math.round(nav.accuracy ?? 0)} m)` : g === 'denied' ? 'permission off' : 'searching for satellites';
  const lw = (l: Level, name: string) => (l === 'active' ? `in use, ${q === 'idle' ? 'connected' : 'good'}` : l === 'weak' ? 'in use, slow / dropping' : l === 'standby' ? (conn.link === 'unknown' ? 'checking' : `not in use (iOS is using ${conn.link === 'wifi' ? 'Wi-Fi' : 'mobile data'})`) : `no ${name} connection`);
  const offWords = off === 'active' ? 'map drawn from saved tiles' : off === 'standby' ? 'saved map covers this area (backup)' : 'no saved map here';
  return (
    <button ref={btn} className={`status-strip press pointer-events-auto ${className}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Connection status">
      <Item label="GPS" level={g} words={gpsWords}><Gps /></Item>
      {/* one Data icon: shows Wi-Fi or mobile, whichever the phone is using right now */}
      {conn.link === 'wifi' || (conn.link !== 'cellular' && wifi === 'active')
        ? <Item label="Data (Wi-Fi)" level={wifi} words={lw(wifi, 'Wi-Fi')}><Wifi arcs={wifi === 'weak' ? 1 : 3} /></Item>
        : <Item label="Data (mobile)" level={cell} words={lw(cell, 'mobile data')} tag="Data"><Bars bars={cell === 'active' ? 4 : cell === 'weak' ? 2 : cell === 'off' ? 0 : 3} /></Item>}
      <Item label="Offline map" level={off} words={offWords}><OffMap /></Item>
      {open && r && createPortal(
        <span className="status-pop pop" role="status" style={up ? { bottom: window.innerHeight - r.top + 8, left: Math.max(10, Math.min(r.left, window.innerWidth - 270)) } : { top: r.bottom + 8, left: Math.max(10, Math.min(r.left, window.innerWidth - 270)) }}>
          <span><b>GPS</b> {gpsWords}</span>
          <span><b>Data</b> {conn.link === 'wifi' ? `Wi-Fi · ${lw(wifi, 'Wi-Fi')}` : conn.link === 'cellular' ? `Mobile · ${lw(cell, 'mobile data')}` : conn.online ? 'connected' : 'no connection'}</span>
          <span><b>Offline map</b> {offWords}</span>
          <span className="opacity-60">GPS works without internet. iOS picks Wi-Fi or mobile data; Gen3 Connect uses whichever is live and falls back to saved maps.</span>
        </span>, document.body)}
    </button>
  );
}
