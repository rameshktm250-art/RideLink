import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNav } from '../../state/nav';
import { useConnectivity, linkLevel, offlineLevel, gpsLevel, netQuality, type Level } from '../../lib/native/connectivity';

const COLOR: Record<string, string> = { active: '#22c55e', weak: '#f59e0b', standby: 'color-mix(in srgb, var(--fg) 45%, transparent)', off: '#ef4444', searching: '#f59e0b', denied: '#ef4444' };

const Gps = () => <path d="M12 2v3M12 19v3M2 12h3M19 12h3M12 7a5 5 0 100 10 5 5 0 000-10zm0 3.2a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6z" />;
const Cell = ({ bars }: { bars: number }) => <>{[0, 1, 2, 3].map((i) => <rect key={i} x={3 + i * 5} y={17 - i * 4} width="3" height={4 + i * 4} rx="1" fill={i < bars ? 'currentColor' : 'none'} />)}</>;
const Wifi = ({ arcs }: { arcs: number }) => <>{[0, 1, 2].map((i) => <path key={i} d={['M8.5 15.5a5 5 0 017 0', 'M5.5 12.3a9.5 9.5 0 0113 0', 'M2.5 9a14 14 0 0119 0'][i]} opacity={i < arcs ? 1 : 0.3} />)}<circle cx="12" cy="19" r="1.4" fill="currentColor" /></>;
const OffMap = () => <><path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z" /><path d="M9 4v13.5M15 6.5V20" opacity=".5" /><path d="M12 9v5m-2.2-2.2L12 14l2.2-2.2" /></>;

function Item({ label, level, words, children }: { label: string; level: Level | 'searching' | 'denied'; words: string; children: React.ReactNode }) {
  const off = level === 'off' || level === 'denied';
  return (
    <span className={`status-item ${level}`} style={{ color: COLOR[level] }} role="img" aria-label={`${label}: ${words}`} title={`${label}: ${words}`}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {children}
        {off && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2.2" />}
      </svg>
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
      <Item label="Mobile data" level={cell} words={lw(cell, 'mobile data')}><Cell bars={cell === 'active' ? 4 : cell === 'weak' ? 2 : 4} /></Item>
      <Item label="Wi-Fi" level={wifi} words={lw(wifi, 'Wi-Fi')}><Wifi arcs={wifi === 'weak' ? 1 : 3} /></Item>
      <Item label="Offline map" level={off} words={offWords}><OffMap /></Item>
      {open && r && createPortal(
        <span className="status-pop pop" role="status" style={up ? { bottom: window.innerHeight - r.top + 8, left: Math.max(10, Math.min(r.left, window.innerWidth - 270)) } : { top: r.bottom + 8, left: Math.max(10, Math.min(r.left, window.innerWidth - 270)) }}>
          <span><b>GPS</b> {gpsWords}</span>
          <span><b>Mobile data</b> {lw(cell, 'mobile data')}</span>
          <span><b>Wi-Fi</b> {lw(wifi, 'Wi-Fi')}</span>
          <span><b>Offline map</b> {offWords}</span>
          <span className="opacity-60">GPS works without internet. iOS picks Wi-Fi or mobile data; RideLink uses whichever is live and falls back to saved maps.</span>
        </span>, document.body)}
    </button>
  );
}
