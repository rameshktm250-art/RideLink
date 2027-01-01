// Every few hours: collect KTM news (Google News) and KTM videos (YouTube channels) into src/lib/ktm/ktm-news.json
// Node 22, no packages. A failed source is skipped; the old file is kept if everything fails.
import { readFileSync, writeFileSync } from 'node:fs';
const OUT = 'src/lib/ktm/ktm-news.json';
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; Gen3ConnectNews/1.0)' };
const txt = async (u, tries = 4) => {
  for (let i = 1; ; i++) {
    try { const r = await fetch(u, { headers: UA }); if (r.ok) return await r.text(); if (i >= tries || r.status === 404) throw new Error(`${r.status} ${u}`); } catch (e) { if (i >= tries) throw e; }
    await new Promise((res) => setTimeout(res, 2500 * i)); // 503 / 429 from YouTube are usually short
  }
};
// spec-sheet comparison pages ("A vs B: price, specs") are not news
const isNews = (t) => !/\bvs\.?\b/i.test(t) && !/price,? spec/i.test(t);
const dec = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? dec(m[1]) : ''; };

const QUERIES = ['KTM Duke', 'KTM 160 Duke', 'KTM 250 Duke', 'KTM Sri Lanka', 'KTM 390 Adventure'];
const articles = new Map();
for (const q of QUERIES) {
  try {
    const xml = await txt(`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:30d')}&hl=en&gl=LK&ceid=LK:en`);
    for (const it of xml.split('<item>').slice(1)) {
      const title = tag(it, 'title'), url = tag(it, 'link'), ts = Date.parse(tag(it, 'pubDate')) || 0, source = tag(it, 'source');
      if (!title || !url || !isNews(title)) continue;
      const clean = source && title.endsWith(` - ${source}`) ? title.slice(0, -(source.length + 3)) : title;
      articles.set(url, { id: url.slice(-24), title: clean, source, url, ts });
    }
  } catch (e) { console.warn('news skipped:', q, String(e).slice(0, 90)); }
}

const HANDLES = ['KTM', 'KTMIndia', 'KTMLanka', 'ktmmotorsports'];
const videos = new Map();
for (const h of HANDLES) {
  try {
    const page = await txt(`https://www.youtube.com/@${h}`);
    const id = (page.match(/"externalId":"(UC[\w-]{22})"/) || page.match(/"channelId":"(UC[\w-]{22})"/) || [])[1];
    if (!id) throw new Error('no channel id');
    const xml = await txt(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
    const channel = tag(xml.split('<entry>')[0], 'title') || h;
    for (const en of xml.split('<entry>').slice(1, 9)) {
      const vid = tag(en, 'yt:videoId'); if (!vid) continue;
      videos.set(vid, { id: vid, title: tag(en, 'title'), channel, ts: Date.parse(tag(en, 'published')) || 0 });
    }
  } catch (e) { console.warn('channel skipped:', h, String(e).slice(0, 90)); }
}

let old = { articles: [], videos: [] };
try { old = JSON.parse(readFileSync(OUT, 'utf8')); } catch { /* first run */ }
const byTs = (a, b) => b.ts - a.ts;
const A = [...articles.values()].sort(byTs).slice(0, 40), V = [...videos.values()].sort(byTs).slice(0, 24);
if (!A.length && !V.length) { console.log('nothing fetched, keeping the old file'); process.exit(0); }
const out = { updated: new Date().toISOString(), articles: A.length ? A : old.articles, videos: V.length ? V : old.videos };
writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`articles ${out.articles.length}, videos ${out.videos.length}`);
