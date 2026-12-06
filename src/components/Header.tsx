import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export function PageHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="safe-t sticky top-0 z-20 border-b border-line bg-bg/90 px-4 pb-3 pt-4 backdrop-blur">
      <div className="mx-auto flex max-w-xl items-end justify-between">
        <div>
          {sub && <div className="label">{sub}</div>}
          <h1 className="display text-3xl leading-none">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          {right}
          <Link to="/settings" aria-label="Settings" className="btn !min-h-10 !px-3">⚙</Link>
        </div>
      </div>
    </header>
  );
}

export const Page = ({ children }: { children: ReactNode }) => (
  <div className="page-body mx-auto max-w-xl space-y-4 px-4 pb-28 pt-4">{children}</div>
);
