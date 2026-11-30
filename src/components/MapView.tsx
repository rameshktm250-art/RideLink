import { useEffect, useRef, useState } from 'react';
import type { LatLng } from '../lib/geo';
import type { Place, Route } from '../lib/nav/types';
import { hasMapsKey, loadGoogleMaps, MAP_ID } from '../lib/maps/loader';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { DemoMap } from './DemoMap';
import { useSettings } from '../state/settings';

interface Props {
  routes: Route[];
  selected: number;
  onSelectRoute?: (i: number) => void;
  position: LatLng | null;
  heading: number | null;
  destination: Place | null;
  via: Place[];
  pins?: Place[];
  following: boolean;
  onMapClick?: (p: LatLng) => void;
  onPinClick?: (p: Place) => void;
  recenterSignal?: number;
}

const dot = (color: string, size = 18) => {
  const d = document.createElement('div');
  d.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5)`;
  return d;
};

export function MapView(p: Props) {
  const theme = useSettings((s) => s.theme);
  if (!hasMapsKey) return <DemoMap routes={p.routes} selected={p.selected} position={p.position} dest={p.destination?.location ?? null} onPick={p.onSelectRoute} follow={p.following} />;
  return <GoogleMapView {...p} dark={theme === 'dark'} />;
}

function GoogleMapView({ routes, selected, onSelectRoute, position, heading, destination, via, pins = [], following, onMapClick, onPinClick, recenterSignal, dark }: Props & { dark: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const lines = useRef<google.maps.Polyline[]>([]);
  const markers = useRef<Record<string, google.maps.marker.AdvancedMarkerElement>>({});
  const pinMarkers = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const rider = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const riderArrow = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        await loadGoogleMaps();
        const { Map } = (await google.maps.importLibrary('maps')) as google.maps.MapsLibrary;
        await google.maps.importLibrary('marker');
        if (dead || !el.current) return;
        map.current = new Map(el.current, {
          center: position ?? DEFAULT_CENTRE, zoom: 15, mapId: MAP_ID, disableDefaultUI: true,
          gestureHandling: 'greedy', clickableIcons: false,
          colorScheme: dark ? google.maps.ColorScheme.DARK : google.maps.ColorScheme.LIGHT,
        });
        map.current.addListener('click', (e: google.maps.MapMouseEvent) => e.latLng && clickRef.current?.({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
        setReady(true);
      } catch (e: any) { setErr(e.message); }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { map.current?.setOptions({ colorScheme: dark ? google.maps.ColorScheme.DARK : google.maps.ColorScheme.LIGHT }); }, [dark, ready]);

  // routes
  useEffect(() => {
    if (!ready || !map.current) return;
    lines.current.forEach((l) => l.setMap(null));
    lines.current = routes.map((r, i) => {
      const line = new google.maps.Polyline({
        path: r.path, map: map.current!, zIndex: i === selected ? 10 : 1,
        strokeColor: i === selected ? '#ff6a00' : '#8a8f9a', strokeOpacity: i === selected ? 0.95 : 0.7, strokeWeight: i === selected ? 8 : 6,
      });
      line.addListener('click', () => onSelectRoute?.(i));
      return line;
    });
    if (!following && routes[selected]) {
      const b = new google.maps.LatLngBounds();
      routes[selected].path.forEach((pt) => b.extend(pt));
      map.current.fitBounds(b, { top: 120, bottom: 360, left: 40, right: 40 });
    }
  }, [routes, selected, ready, following, onSelectRoute]);

  // destination + via markers
  useEffect(() => {
    if (!ready || !map.current) return;
    Object.values(markers.current).forEach((m) => (m.map = null));
    markers.current = {};
    const set = (id: string, pos: LatLng, content: HTMLElement) => {
      markers.current[id] = new google.maps.marker.AdvancedMarkerElement({ map: map.current!, position: pos, content });
    };
    if (destination) set('dest', destination.location, dot('#22c55e', 22));
    via.forEach((v, i) => set(`via${i}`, v.location, dot('#3b82f6', 16)));
  }, [destination, via, ready]);

  // nearby pins
  useEffect(() => {
    if (!ready || !map.current) return;
    pinMarkers.current.forEach((m) => (m.map = null));
    pinMarkers.current = pins.map((pl) => {
      const m = new google.maps.marker.AdvancedMarkerElement({ map: map.current!, position: pl.location, content: dot('#fbbf24', 16), title: pl.name });
      m.addListener('click', () => onPinClick?.(pl));
      return m;
    });
  }, [pins, ready, onPinClick]);

  // rider
  useEffect(() => {
    if (!ready || !map.current || !position) return;
    if (!rider.current) {
      const wrap = document.createElement('div');
      wrap.className = 'pulse-ring';
      wrap.style.cssText = 'width:22px;height:22px;border-radius:50%;background:#ff6a00;border:3px solid #fff;display:grid;place-items:center';
      const arrow = document.createElement('div');
      arrow.style.cssText = 'width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:9px solid #fff;transition:transform .3s';
      wrap.appendChild(arrow);
      riderArrow.current = arrow;
      rider.current = new google.maps.marker.AdvancedMarkerElement({ map: map.current, position, content: wrap, zIndex: 100 });
    }
    rider.current.position = position;
    if (riderArrow.current && heading != null) riderArrow.current.style.transform = `rotate(${heading}deg)`;
    if (following) map.current.moveCamera({ center: position, zoom: 17, heading: heading ?? 0, tilt: 45 });
  }, [position, heading, following, ready]);

  useEffect(() => {
    if (!recenterSignal || !map.current || !position) return;
    map.current.panTo(position);
    map.current.setZoom(16);
  }, [recenterSignal]); // eslint-disable-line

  if (err) return <div className="grid h-full place-items-center bg-bg p-6 text-center text-sm text-muted">Map failed to load: {err}<br />Check the API key, billing and referrer restrictions.</div>;
  return <div ref={el} className="h-full w-full" />;
}
