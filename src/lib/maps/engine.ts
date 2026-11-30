import { useSettings } from '../../state/settings';
import { hasMapsKey } from './loader';

export type Engine = 'osm' | 'google' | 'demo';

/** Which map/routing stack is active. Google is used only if chosen *and* a key exists. */
export function engine(): Engine {
  const e = useSettings.getState().engine;
  if (e === 'google' && !hasMapsKey) return 'osm';
  return e ?? 'osm';
}
export const isDemo = () => engine() === 'demo';
export const ENGINE_LABEL: Record<Engine, string> = { osm: 'OpenStreetMap (free)', google: 'Google Maps', demo: 'Offline demo' };
