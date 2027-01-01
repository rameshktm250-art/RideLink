import { useEffect, useState } from 'react';
import bundledNews from './ktm-news.json';
import bundledSocial from './ktm-social.json';

export type Article = { id: string; title: string; source: string; url: string; ts: number };
export type Video = { id: string; title: string; channel: string; ts: number };
export type NewsData = { updated: string; articles: Article[]; videos: Video[] };
export type Platform = 'youtube' | 'instagram' | 'facebook' | 'tiktok';
export type Embed = { platform: Platform; src: string; url: string; tall: boolean };

const BASE = 'https://raw.githubusercontent.com/rameshktm250-art/RideLink/main/src/lib/ktm';
const NEWS_KEY = 'rl.ktmNews', SOCIAL_KEY = 'rl.ktmSocial';

/** Turn a pasted link into the platform's own embed player (plays inside the app). null = not a supported link. */
export function parseEmbed(input: string): Embed | null {
  let u: URL;
  try { u = new URL(input.trim()); } catch { return null; }
  const h = u.hostname.replace(/^(www\.|m\.|web\.|mbasic\.)/, '');
  const url = u.toString();
  if (h === 'youtu.be' || h.endsWith('youtube.com')) {
    const id = h === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1] ?? '';
    return /^[\w-]{11}$/.test(id) ? { platform: 'youtube', src: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0`, url, tall: u.pathname.startsWith('/shorts') } : null;
  }
  if (h === 'instagram.com') {
    const m = u.pathname.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/);
    return m ? { platform: 'instagram', src: `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed/`, url, tall: true } : null;
  }
  if (h === 'tiktok.com') {
    const m = u.pathname.match(/\/video\/(\d+)/);
    return m ? { platform: 'tiktok', src: `https://www.tiktok.com/embed/v2/${m[1]}`, url, tall: true } : null;
  }
  if (h === 'facebook.com' || h === 'fb.watch' || h === 'fb.com') {
    const video = h === 'fb.watch' || /\/(videos?|reel|watch)\b/.test(u.pathname);
    const href = encodeURIComponent(url);
    return { platform: 'facebook', src: video ? `https://www.facebook.com/plugins/video.php?href=${href}&show_text=false&width=500` : `https://www.facebook.com/plugins/post.php?href=${href}&show_text=true&width=500`, url, tall: !video };
  }
  return null;
}

function read<T>(key: string, fallback: T): T { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch { return fallback; } }

/** News + videos: the bundled copy first, then the fresh copy a GitHub job saves every few hours. */
export function useNews() {
  const [data, setData] = useState<NewsData>(() => { const c = read<NewsData | null>(NEWS_KEY, null); const b = bundledNews as NewsData; return c && c.updated >= b.updated ? c : b; });
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let dead = false;
    fetch(`${BASE}/ktm-news.json?t=${Math.floor(Date.now() / 6e5)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: NewsData) => { if (dead || !d?.updated) return; try { localStorage.setItem(NEWS_KEY, JSON.stringify(d)); } catch { /* full */ } setData(d); })
      .catch(() => {}).finally(() => !dead && setLoading(false));
    return () => { dead = true; };
  }, []);
  return { data, loading };
}

/** Posts (Instagram / Facebook / TikTok / YouTube links): ours from a file + the ones this rider pasted. */
export function useSocial() {
  const [mine, setMine] = useState<string[]>(() => read<string[]>(SOCIAL_KEY, []));
  const [shared, setShared] = useState<string[]>(bundledSocial as string[]);
  useEffect(() => {
    fetch(`${BASE}/ktm-social.json?t=${Math.floor(Date.now() / 6e5)}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (Array.isArray(d)) setShared(d); }).catch(() => {});
  }, []);
  const save = (l: string[]) => { setMine(l); try { localStorage.setItem(SOCIAL_KEY, JSON.stringify(l)); } catch { /* full */ } };
  return {
    mine, shared,
    add: (link: string): 'ok' | 'bad' | 'dup' => { const e = parseEmbed(link); if (!e) return 'bad'; if (mine.includes(e.url)) return 'dup'; save([e.url, ...mine]); return 'ok'; },
    remove: (url: string) => save(mine.filter((x) => x !== url)),
  };
}
