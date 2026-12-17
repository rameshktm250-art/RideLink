import { createContext, useContext, useState, type ReactNode } from 'react';
import { Expand } from './Sheet';
import { Icon, type IconName } from './Icon';

/** Compact cascade menu: one row per group; tap to open it (others close). No endless scrolling. */
const Ctx = createContext<{ open: string | null; set: (k: string | null) => void }>({ open: null, set: () => {} });
export function FoldGroup({ children, first = null }: { children: ReactNode; first?: string | null }) {
  const [open, set] = useState<string | null>(first);
  return <Ctx.Provider value={{ open, set }}><div className="fold-group">{children}</div></Ctx.Provider>;
}
export function Fold({ title, icon = 'cog', hint, children }: { title: string; icon?: IconName; hint?: string; children: ReactNode }) {
  const c = useContext(Ctx);
  const on = c.open === title;
  return (
    <section className={`fold ${on ? 'on' : ''}`}>
      <button className="fold-h press" onClick={() => c.set(on ? null : title)} aria-expanded={on}>
        <span className="pm-ic"><Icon name={icon} size={17} /></span>
        <span className="min-w-0 flex-1 text-left"><b className="block truncate">{title}</b>{hint && !on && <span className="block truncate text-[11.5px] font-medium text-muted">{hint}</span>}</span>
        <Icon name="chevronDown" size={16} className={`text-muted transition-transform duration-300 ${on ? 'rotate-180' : ''}`} />
      </button>
      <Expand open={on}><div className="fold-b">{children}</div></Expand>
    </section>
  );
}
