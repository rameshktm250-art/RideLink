import type { Map as MLMap } from 'maplibre-gl';

/** Free extra map looks layered over the OpenFreeMap style. No keys, no accounts. */
export interface MapLook {
  style: 'default' | 'satellite' | 'terrain';
  buildings3d: boolean;
  pois: boolean;
  noBikeRoads: boolean;
  dark: boolean;
}

/** Esri World Imagery (free satellite photos, attribution required). */
export const SATELLITE_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
/** AWS Terrain Tiles (public open data, terrarium encoding) for hill shading. */
export const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

const OWN = ['rl-sat', 'rl-hill', 'rl-3d', 'rl-nobike'];

/** The id of the first label layer: our overlays go underneath labels so street names stay readable. */
function firstSymbol(m: MLMap): string | undefined {
  return m.getStyle().layers?.find((l) => l.type === 'symbol')?.id;
}
/** The first road line: satellite and hills sit under roads (hybrid look). */
function firstRoad(m: MLMap): string | undefined {
  return m.getStyle().layers?.find((l: any) => l.type === 'line' && l['source-layer'] === 'transportation')?.id ?? firstSymbol(m);
}
function vectorSource(m: MLMap): string | undefined {
  const src = m.getStyle().sources ?? {};
  return Object.keys(src).find((k) => (src as any)[k].type === 'vector');
}
const vis = (m: MLMap, id: string, on: boolean) => { try { m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); } catch { /* layer gone */ } };

/** Apply (or re-apply after a style switch) the chosen look. Safe to call many times. */
export function applyMapLook(m: MLMap, look: MapLook) {
  if (!m.isStyleLoaded() && !m.getStyle()?.layers?.length) return;
  for (const id of OWN) if (m.getLayer(id)) m.removeLayer(id);
  const layers = m.getStyle().layers ?? [];
  const vec = vectorSource(m);
  const sat = look.style === 'satellite';

  // the style's own fills (land, parks, water) are hidden under a satellite photo; roads + names stay on top
  for (const l of layers as any[]) {
    if (OWN.includes(l.id)) continue;
    if (l.type === 'fill' && l['source-layer'] !== 'building') vis(m, l.id, !sat);
    if (l.type === 'background') vis(m, l.id, !sat);
    if (l.type === 'fill-extrusion' || (l.type === 'fill' && l['source-layer'] === 'building')) vis(m, l.id, l.type === 'fill-extrusion' ? look.buildings3d : !look.buildings3d && !sat);
    if (l.type === 'symbol' && l['source-layer'] === 'poi') vis(m, l.id, look.pois);
  }

  if (sat) {
    if (!m.getSource('rl-sat')) m.addSource('rl-sat', { type: 'raster', tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
    m.addLayer({ id: 'rl-sat', type: 'raster', source: 'rl-sat', paint: { 'raster-fade-duration': 150 } }, layers[0]?.id === 'rl-sat' ? undefined : (layers.find((l) => l.type !== 'background')?.id));
  }
  if (look.style === 'terrain') {
    if (!m.getSource('rl-dem')) m.addSource('rl-dem', { type: 'raster-dem', tiles: [DEM_TILES], tileSize: 256, maxzoom: 14, encoding: 'terrarium', attribution: 'Terrain: Mapzen / AWS Open Data' });
    m.addLayer({ id: 'rl-hill', type: 'hillshade', source: 'rl-dem', paint: {
      'hillshade-exaggeration': 0.55,
      'hillshade-shadow-color': look.dark ? '#000000' : '#5a5040',
      'hillshade-highlight-color': look.dark ? '#3a3f48' : '#ffffff',
      'hillshade-accent-color': look.dark ? '#111318' : '#7a6a50',
    } }, firstRoad(m));
  }
  // 3D buildings: use the style's own extrusion if it has one, otherwise add ours (the dark style has none)
  const hasOwn3d = layers.some((l) => l.type === 'fill-extrusion' && !OWN.includes(l.id));
  if (look.buildings3d && !hasOwn3d && vec) {
    m.addLayer({ id: 'rl-3d', type: 'fill-extrusion', source: vec, 'source-layer': 'building', minzoom: 14, paint: {
      'fill-extrusion-color': look.dark || sat ? '#2c3039' : '#d9d3c7',
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': sat ? 0.55 : 0.85,
    } } as any, firstSymbol(m));
  }
  // Sri Lankan expressways: motorcycles not allowed, so they're drawn red
  if (look.noBikeRoads && vec) {
    m.addLayer({ id: 'rl-nobike', type: 'line', source: vec, 'source-layer': 'transportation', minzoom: 7,
      filter: ['==', ['get', 'class'], 'motorway'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ef4444', 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 16, 7], 'line-dasharray': [2, 1.5] } } as any,
      m.getLayer('route-case') ? 'route-case' : firstSymbol(m));
  }
}
