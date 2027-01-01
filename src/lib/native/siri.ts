/**
 * Siri / Shortcuts (iOS): "Hey Siri, navigate home with Gen3 Connect".
 * Gen3Intents.swift leaves a small request for the app; this reads it and acts as if the rider tapped.
 * It only uses the navigation store's normal actions (plan / start / stop); the TFT code is not involved.
 */
import { Capacitor } from '@capacitor/core';
import { useNav } from '../../state/nav';
import { autocomplete, placeDetails } from '../maps/places';
import { takeSiriCommand } from './liveActivity';
import type { Place } from '../nav/types';
import type { SavedPlace } from '../data/types';

const savedPlaces = (): SavedPlace[] => { try { return JSON.parse(localStorage.getItem('rl.local.places') ?? '[]'); } catch { return []; } };
const asPlace = (p: SavedPlace): Place => ({ id: p.id, name: p.name, address: p.address, location: p.location });

async function findPlace(q: string): Promise<Place | null> {
  const key = q.trim().toLowerCase();
  const list = savedPlaces();
  const mine = key === 'home' || key === 'work' ? list.find((x) => x.kind === key) : list.find((x) => x.kind === 'favourite' && `${x.label ?? ''} ${x.name}`.toLowerCase().includes(key));
  if (mine) return asPlace(mine);
  const found = await autocomplete(q).catch(() => []);
  return found.length ? placeDetails(found[0]).catch(() => null) : null;
}

async function run(cmd: { cmd?: string; q?: string }) {
  const nav = useNav.getState();
  if (cmd.cmd === 'end') {
    nav.stop(true);
    useNav.setState({ destination: null, via: [], routes: [], error: null, mode: 'idle' });
    return;
  }
  if (cmd.cmd === 'navigate' && cmd.q) {
    const place = await findPlace(cmd.q);
    if (!place) { useNav.setState({ error: `Siri: could not find “${cmd.q}”` }); return; }
    await nav.plan(place);
    const n = useNav.getState();
    if (n.mode === 'preview' && n.routes.length) n.start();
  }
}

export function startSiriCommands() {
  if (Capacitor.getPlatform() !== 'ios') return;
  let busy = false;
  const check = async () => {
    if (busy) return; busy = true;
    try { const c = await takeSiriCommand(); if (c?.cmd) await run(c); } catch { /* nothing waiting */ } finally { busy = false; }
  };
  // the request can arrive a moment after the app comes to the front
  const burst = () => { let n = 0; const t = setInterval(() => { void check(); if (++n >= 12) clearInterval(t); }, 500); };
  burst();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) burst(); });
}
