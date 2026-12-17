// Daily DPMC check: reads DPMC's KTM pages and updates src/lib/ktm/ktm-lk.json
// (prices, photos, new or dropped models). Run by .github/workflows/ktm-data.yml.
import fs from 'node:fs';

const FILE = new URL('../src/lib/ktm/ktm-lk.json', import.meta.url);
const BASE = 'https://www.dpmco.com';
const CATS = [['Naked', '/en/products/motorcycles/ktm/duke.html'], ['Adventure', '/en/products/motorcycles/ktm/adventure.html'], ['', '/en/products/motorcycles/ktm.html']];
const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));

async function get(path) {
  const r = await fetch(path.startsWith('http') ? path : BASE + path, { headers: { 'user-agent': 'Gen3Connect-price-check/1.0 (+github.com/rameshktm250-art/RideLink)' } });
  return { status: r.status, html: r.ok ? await r.text() : '' };
}
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const found = new Map(); // url -> category
let reachable = false;
for (const [cat, path] of CATS) {
  const { html } = await get(path).catch(() => ({ html: '' }));
  if (!html) continue;
  reachable = true;
  for (const m of html.matchAll(/(?:https:\/\/www\.dpmco\.com)?(\/en\/product\/motorcycle\/(?:ktm-)?[a-z0-9-]+\.html)/gi)) {
    const u = BASE + m[1];
    if (/ktm/i.test(m[1]) && (!found.has(u) || cat)) found.set(u, cat || found.get(u) || 'Naked');
  }
}
if (!reachable) { console.log('DPMC site not reachable today; nothing changed.'); process.exit(0); }
for (const b of data.bikes) if (!found.has(b.url)) found.set(b.url, b.cat);

const bikes = [];
for (const [url, cat] of found) {
  const { status, html } = await get(url).catch(() => ({ status: 0, html: '' }));
  const old = data.bikes.find((b) => b.url === url);
  if (status === 404 || status === 410) { console.log(`dropped: ${url}`); continue; }
  if (!html) { if (old) bikes.push(old); continue; }
  const price = html.match(/LKR\s*([\d,]+)(?:\.\d+)?/i);
  // the model's own photo: every <img> on the page, best guess first (pages also show other brands' thumbnails)
  const srcs = [...html.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/gi)].map((m) => new URL(m[1], url).href);
  const slugWords = url.split('/').pop().replace(/\.html$/, '').split('-').filter((w) => w.length > 1);
  const score = (u) => { const f = u.split('/').pop().toLowerCase(); return (/ktm/.test(f) ? 3 : 0) + slugWords.filter((w) => f.includes(w)).length + (/thumb|logo|icon|banner/.test(u) ? -5 : 0); };
  const cands = [...new Set(srcs)].filter((u) => /\.(png|jpe?g|webp)(\?|$)/i.test(u)).sort((x, y) => score(y) - score(x));
  console.log(`photos on ${url}:`, cands.slice(0, 6).join(' | '));
  const img = cands.find((u) => score(u) > 0);
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<title>([\s\S]*?)<\/title>/i);
  const name = h1 ? text(h1[1]).replace(/^KTM\s+/i, '').replace(/\s*\|.*$/, '').replace(/\b20\d\d\b/, '').trim() : null;
  const b = old ? { ...old } : { id: url.split('/').pop().replace(/\.html$/, '').replace(/^ktm-/, '').replace(/-\d+$/, ''), name: name || 'KTM', cat, cc: +(name?.match(/\d{2,4}/)?.[0] ?? 0), ps: 0, nm: 0, dash: 'TFT', features: [], url };
  if (price) b.price = +price[1].replace(/,/g, '');
  if (img) {
    // keep our own copy, so the app never depends on DPMC allowing outside apps to load their photos
    try {
      const r = await fetch(img, { headers: { 'user-agent': 'Mozilla/5.0', referer: url } });
      const buf = Buffer.from(await r.arrayBuffer());
      const type = r.headers.get('content-type') || '';
      if (r.ok && /image/.test(type) && buf.length > 4000) {
        const ext = /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg';
        fs.mkdirSync(new URL('../ktm-photos/', import.meta.url), { recursive: true });
        fs.writeFileSync(new URL(`../ktm-photos/${b.id}.${ext}`, import.meta.url), buf);
        b.image = `https://raw.githubusercontent.com/rameshktm250-art/RideLink/main/ktm-photos/${b.id}.${ext}`;
        b.dpmcImage = img;
        console.log(`saved photo for ${b.id}: ${img} (${buf.length} bytes)`);
      } else console.log(`photo not usable for ${b.id}: ${img} ${r.status} ${type} ${buf.length}`);
    } catch (e) { console.log(`photo download failed for ${b.id}: ${e.message}`); }
  }
  if (!old && name) b.name = name.replace(/\b(duke|adventure|rc|enduro|smc)\b/gi, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  if (b.price) bikes.push(b);
}
if (!bikes.length) { console.log('No models read; keeping the old list.'); process.exit(0); }
bikes.sort((a, b) => (a.id === 'duke-250' ? -1 : b.id === 'duke-250' ? 1 : a.price - b.price));
const before = JSON.stringify(data.bikes);
data.bikes = bikes;
data.updated = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // Sri Lanka date
fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n');
console.log(before === JSON.stringify(bikes) ? 'Checked: no price changes.' : 'Prices / models updated.');
for (const b of bikes) console.log(`${b.name}: LKR ${b.price}`);
