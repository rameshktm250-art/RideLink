/** Small stroke icon set (24×24), drawn for RideLink. */
const P: Record<string, string> = {
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zm9 16l-4.2-4.2',
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  fuel: 'M4 20V5a1 1 0 011-1h8a1 1 0 011 1v15M3 20h12M6 8h6M14 9l3 3v6a1.5 1.5 0 003 0V9l-3-3',
  wrench: 'M14.5 6.5a4 4 0 00-5.3 5L4 16.7 7.3 20l5.2-5.2a4 4 0 005-5.3l-2.5 2.5-2.8-.7-.7-2.8z',
  hospital: 'M4 21V5h16v16M10 9h4M12 7v4M9 21v-5h6v5',
  police: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z',
  food: 'M7 3v8a2 2 0 002 2v8M11 3v8M7 7h4M17 3c-2 2-2 6 0 8v10',
  parking: 'M5 3h14v18H5zM10 17V8h3a2.5 2.5 0 010 5h-3',
  locate: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3',
  traffic: 'M9 3h6v18H9zM12 7v0M12 12v0M12 17v0',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v7h14v-7',
  sos: 'M12 9v4M12 17v.5M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l5 5M22 9l-5 5',
  close: 'M6 6l12 12M18 6L6 18',
  star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z',
  plus: 'M12 5v14M5 12h14',
  chevronUp: 'M6 15l6-6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  cloud: 'M7 18h10.5a4 4 0 00.6-7.96A6 6 0 006.4 9.2 4.5 4.5 0 007 18z',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1.5-4 5-6 8-6s6.5 2 8 6',
  timeline: 'M4 19h16M6 15l4-5 3 3 5-7',
  map: 'M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5',
  cog: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 13a7.6 7.6 0 000-2l2-1.5-2-3.4-2.3.9a7 7 0 00-1.7-1L15 3.5h-4l-.4 2.5a7 7 0 00-1.7 1l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 000 2l-2 1.5 2 3.4 2.3-.9a7 7 0 001.7 1l.4 2.5h4l.4-2.5a7 7 0 001.7-1l2.3.9 2-3.4z',
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17v.5',
  chevronRight: 'M9 6l6 6-6 6',
  bike: 'M5.5 19.5a3 3 0 100-6 3 3 0 000 6zm13 0a3 3 0 100-6 3 3 0 000 6zM3.5 11.5l5.5 1c.9-2.2 2.2-3 4.3-3h2l1.4 2.2-2.6 3.8h-3.6L9 12.5M5.5 16.5l5-1.5M18.5 16.5l-2.4-7.3M14.8 8.4h2.8',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  route: 'M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM6 15V9a4 4 0 014-4h2M18 9v6a4 4 0 01-4 4h-2',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  shield: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM9 12l2 2 4-4',
  play: 'M7 4l13 8-13 8z',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  bluetooth: 'M7 7l10 10-5 5V2l5 5L7 17',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  pin: 'M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  gauge: 'M4 16a8 8 0 1116 0M12 16l4-5',
  check: 'M5 12l5 5 9-10',
  info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5v.5',
  sat: 'M4 20l4-4M13 4l7 7-3 3-7-7zM9 8l-4 4 7 7 4-4M15 21a6 6 0 006-6',
};
export type IconName = keyof typeof P;
export function Icon({ name, size = 22, className = '', strokeWidth = 2 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}
