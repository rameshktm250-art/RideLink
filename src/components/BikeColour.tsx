/** Bike colour: a few common motorcycle paints plus "Custom" for anything else. */
export const BIKE_COLOURS: { hex: string; name: string }[] = [
  { hex: '#ff6a00', name: 'Orange' }, { hex: '#111214', name: 'Black' }, { hex: '#f4f4f2', name: 'White' },
  { hex: '#8d939b', name: 'Grey' }, { hex: '#1d4ed8', name: 'Blue' }, { hex: '#c1121f', name: 'Red' },
  { hex: '#15803d', name: 'Green' }, { hex: '#eab308', name: 'Yellow' },
];
export const colourName = (hex?: string) => (hex ? BIKE_COLOURS.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? 'Custom' : '');

export function ColourDot({ hex, size = 12 }: { hex?: string; size?: number }) {
  if (!hex) return null;
  return <span className="inline-block shrink-0 rounded-full align-middle" style={{ width: size, height: size, background: hex, boxShadow: '0 0 0 1.5px rgba(255,255,255,.55), 0 0 0 2.5px rgba(0,0,0,.35)' }} />;
}

export function BikeColourPicker({ value, onChange }: { value?: string; onChange: (hex: string) => void }) {
  const custom = !!value && colourName(value) === 'Custom';
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {BIKE_COLOURS.map((c) => (
          <button key={c.hex} type="button" className={`press h-9 w-9 rounded-full border-2 ${value?.toLowerCase() === c.hex ? 'border-accent' : 'border-line'}`}
            style={{ background: c.hex }} onClick={() => onChange(c.hex)} aria-label={`Bike colour ${c.name}`} aria-pressed={value?.toLowerCase() === c.hex} />
        ))}
        <label className={`press relative grid h-9 w-9 cursor-pointer place-items-center overflow-hidden rounded-full border-2 text-[10px] font-bold ${custom ? 'border-accent' : 'border-line'}`}
          style={{ background: custom ? value : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} aria-label="Custom bike colour">
          <input type="color" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={value || '#ff6a00'} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
      {value && <div className="text-xs text-muted">Colour: <b className="text-fg">{colourName(value)}</b></div>}
    </div>
  );
}
