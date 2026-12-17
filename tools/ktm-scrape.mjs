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
  // the model's own photo: a product image with 'ktm' in its name (pages also show other brands' thumbnails)
  const imgs = [...html.matchAll(/\/public\/images\/product\/[^"'\s)]+\.(?:png|jpe?g|webp)/gi)].map((m) => m[0]).filter((u) => /ktm/i.test(u.split('/').pop()));
  const img = imgs.find((u) => !/\/thumb\//.test(u)) ?? imgs[0];
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<title>([\s\S]*?)<\/title>/i);
  const name = h1 ? text(h1[1]).replace(/^KTM\s+/i, '').replace(/\s*\|.*$/, '').replace(/\b20\d\d\b/, '').trim() : null;
  const b = old ? { ...old } : { id: url.split('/').pop().replace(/\.html$/, '').replace(/^ktm-/, '').replace(/-\d+$/, ''), name: name || 'KTM', cat, cc: +(name?.match(/\d{2,4}/)?.[0] ?? 0), ps: 0, nm: 0, dash: 'TFT', features: [], url };
  if (price) b.price = +price[1].replace(/,/g, '');
  if (img) b.image = BASE + img;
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
