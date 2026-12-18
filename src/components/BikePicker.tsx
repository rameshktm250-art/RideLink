import { createPortal } from 'react-dom';
import { MODELS, modelById } from '../lib/data/models';

/** Pop-up: pick your Gen 3 KTM, then its official colour (mockup 2). */
export function BikePicker({ open, modelId, colour, onClose, onPick }: {
  open: boolean; modelId: string; colour?: string; onClose: () => void;
  onPick: (v: { modelId: string; colour?: string }) => void;
}) {
  if (!open) return null;
  const m = modelById(modelId);
  const groups = ['Duke', 'Adventure · Enduro · Supermoto', 'Other'] as const;
  const swatch = (hex: string, accent: string) => `linear-gradient(135deg, ${hex} 58%, ${accent} 59%, ${accent} 66%, ${hex} 67%)`;
  return createPortal(
    <div className="bp-wrap" onClick={onClose}>
      <div className="bp-sheet sheet-up" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Your bike">
        <div className="grab-bar" />
        <div className="flex items-center justify-between px-5 pb-2 pt-1">
          <span className="text-[17px] font-bold">Your bike</span>
          <button className="press grid h-9 w-9 place-items-center rounded-full text-muted" onClick={onClose} aria-label="Close bike picker">✕</button>
        </div>
        <div className="max-h-[78dvh] overflow-y-auto pb-[calc(var(--safe-area-inset-bottom, env(safe-area-inset-bottom))+16px)]">
          {groups.map((g) => {
            const list = MODELS.filter((x) => x.group === g);
            if (!list.length) return null;
            return (
              <div key={g}>
                <div className="bp-sec">{g.toUpperCase()}</div>
                {list.map((x) => (
                  <button key={x.id} className={`bp-model press ${x.id === m.id ? 'on' : ''}`} aria-pressed={x.id === m.id}
                    onClick={() => onPick({ modelId: x.id, colour: x.colours?.some((c) => c.hex === colour) ? colour : x.colours?.[0]?.hex ?? colour })}>
                    <span className="flex-1 text-left">{x.short ?? x.label}</span>
                    {x.dash && <span className={`bp-badge ${x.dash === 'TFT nav' ? 'ok' : ''}`}>{x.dash}</span>}
                  </button>
                ))}
              </div>
            );
          })}
          {m.colours?.length ? (
            <>
              <div className="bp-sec">{(m.short ?? m.label).toUpperCase()} COLOURS</div>
              <div className="bp-sw">
                {m.colours.map((c) => (
                  <button key={c.hex} className={`press ${colour?.toLowerCase() === c.hex ? 'on' : ''}`} aria-label={`Colour ${c.name}`} aria-pressed={colour?.toLowerCase() === c.hex}
                    onClick={() => onPick({ modelId: m.id, colour: c.hex })}>
                    <i style={{ background: swatch(c.hex, c.accent) }} />{c.name}
                  </button>
                ))}
                <label className={`press ${colour && !m.colours.some((c) => c.hex === colour.toLowerCase()) ? 'on' : ''}`} aria-label="Custom colour">
                  <i style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} />Custom
                  <input type="color" className="sr-only" value={colour || '#ff6a00'} onChange={(e) => onPick({ modelId: m.id, colour: e.target.value })} />
                </label>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>, document.body);
}
