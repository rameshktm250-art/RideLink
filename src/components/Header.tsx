import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

/** Big page title with the last word in orange ("My garage"), no frame or divider. */
export function PageHeader({ title, sub, right, back }: { title: string; sub?: string; right?: ReactNode; back?: boolean }) {
  const words = title.split(' ');
  const last = words.length > 1 ? words.pop() : '';
  return (
    <header className="ptitle sticky top-0 z-20 mx-auto max-w-xl bg-bg/85 backdrop-blur-xl">
      {back && <button className="ibtn press" onClick={() => history.back()} aria-label="Back"><svg width="18" height="18" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
      <div className="min-w-0 flex-1">
        <h1 className="truncate">{words.join(' ')} {last && <b>{last}</b>}</h1>
        {sub && <div className="truncate text-[12px] font-medium text-muted">{sub}</div>}
      </div>
      {right}
      <Link to="/settings" aria-label="Settings" className="ibtn press"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg></Link>
    </header>
  );
}

export const Page = ({ children }: { children: ReactNode }) => (
  <div className="page-body mx-auto max-w-xl space-y-3 px-4 pb-28 pt-2">{children}</div>
);
