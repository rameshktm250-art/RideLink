import { useMemo, useState } from 'react';
import { useNews, useSocial, parseEmbed, type Embed, type Platform } from '../lib/ktm/news';

type Filter = 'all' | 'video' | 'social' | 'article';
const FILTERS: { k: Filter; label: string }[] = [{ k: 'all', label: 'All' }, { k: 'video', label: 'Videos' }, { k: 'social', label: 'Posts' }, { k: 'article', label: 'Articles' }];
const NAME: Record<Platform, string> = { youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };

const ago = (ts: number) => {
  const m = Math.max(0, Math.round((Date.now() - ts) / 6e4));
  if (m < 60) return `${m || 1}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  const d = Math.round(m / 1440);
  return d < 30 ? `${d}d ago` : new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/** A post or video that plays right here: tap, and the platform's own player opens inside the card. */
function Player({ e, title, sub, thumb, onRemove }: { e: Embed; title: string; sub?: string; thumb?: string; onRemove?: () => void }) {
  const [on, setOn] = useState(false);
  return (
    <div className={`kn-card ${on ? 'on' : ''}`}>
      <div className="kn-head"><span className={`kn-badge ${e.platform}`}>{NAME[e.platform]}</span>{onRemove && <button className="kn-x press" onClick={onRemove} aria-label="Remove post">✕</button>}</div>
      {on ? (
        <iframe className={`kn-frame ${e.tall ? 'tall' : 'wide'}`} src={e.src} title={title} loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen />
      ) : (
        <button className="kn-play press" onClick={() => setOn(true)} style={thumb ? { backgroundImage: `linear-gradient(rgba(0,0,0,.25),rgba(0,0,0,.6)),url(${thumb})` } : undefined}>
          <span className="kn-tri" aria-hidden>▶</span><b>{title}</b>{sub && <small>{sub}</small>}<em>Tap to play here</em>
        </button>
      )}
    </div>
  );
}

export function NewsTab() {
  const { data, loading } = useNews();
  const social = useSocial();
  const [f, setF] = useState<Filter>('all');
  const [link, setLink] = useState('');
  const [msg, setMsg] = useState('');

  const vids = useMemo(() => data.videos.map((v) => ({ v, e: parseEmbed(`https://www.youtube.com/watch?v=${v.id}`)! })), [data.videos]);
  const posts = useMemo(() => [...social.mine.map((u) => ({ u, mine: true })), ...social.shared.filter((u) => !social.mine.includes(u)).map((u) => ({ u, mine: false }))]
    .map((p) => ({ ...p, e: parseEmbed(p.u) })).filter((p): p is { u: string; mine: boolean; e: Embed } => !!p.e), [social.mine, social.shared]);

  const add = () => {
    const r = social.add(link);
    setMsg(r === 'ok' ? 'Added. Scroll to Posts.' : r === 'dup' ? 'That post is already there.' : 'Paste a link to an Instagram post or reel, a Facebook post or video, a TikTok video or a YouTube video.');
    if (r === 'ok') { setLink(''); setF('social'); }
  };
  const show = (k: Filter) => f === 'all' || f === k;

  return (
    <div className="kn">
      <div className="kn-chips" role="tablist">{FILTERS.map((x) => <button key={x.k} role="tab" aria-selected={f === x.k} className={`press ${f === x.k ? 'on' : ''}`} onClick={() => setF(x.k)}>{x.label}</button>)}</div>

      {show('video') && vids.length > 0 && <>
        <div className="kn-h">Videos</div>
        {vids.map(({ v, e }) => <Player key={v.id} e={e} title={v.title} sub={`${v.channel} · ${ago(v.ts)}`} thumb={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} />)}
      </>}

      {show('social') && <>
        <div className="kn-h">Posts</div>
        <div className="kn-add">
          <input className="input" value={link} onChange={(e) => { setLink(e.target.value); setMsg(''); }} placeholder="Paste an Instagram / Facebook / TikTok / YouTube link" inputMode="url" autoCapitalize="off" autoCorrect="off" aria-label="Post link" />
          <button className="btn btn-primary press" onClick={add} disabled={!link.trim()}>Add</button>
        </div>
        {msg && <div className="kn-msg">{msg}</div>}
        {posts.length === 0 && <div className="kn-empty">Find a KTM post in Instagram, Facebook or TikTok, tap Share, copy the link and paste it above. It plays right here in the app.</div>}
        {posts.map((p) => <Player key={p.u} e={p.e} title="Open post" onRemove={p.mine ? () => social.remove(p.u) : undefined} />)}
      </>}

      {show('article') && <>
        <div className="kn-h">Articles</div>
        {data.articles.length === 0 && <div className="kn-empty">{loading ? 'Loading the latest KTM news…' : 'No news yet. It appears after the next update (every few hours).'}</div>}
        {data.articles.map((a) => (
          <a key={a.id} className="kn-art press" href={a.url} target="_blank" rel="noreferrer noopener">
            <b>{a.title}</b><span>{a.source}{a.source ? ' · ' : ''}{ago(a.ts)}</span>
          </a>
        ))}
        {data.articles.length > 0 && <div className="kn-note">News sites do not allow their pages inside other apps, so articles open in your browser. Videos and posts play here.</div>}
      </>}
    </div>
  );
}
