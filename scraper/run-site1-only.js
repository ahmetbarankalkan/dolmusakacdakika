// scraper/run-site1-only.js
// ankaradolmus.com rotalarını çekip ankara-dolmus-rotalari.json'a kaydet
// dolmusla.com (puppeteer) ayrıca çalıştırılır

import fetch from 'node-fetch';
import fs    from 'fs/promises';
import path  from 'path';
import { fileURLToPath } from 'url';

const __dirname   = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_FILE = path.join(__dirname, 'ankara-dolmus-rotalari.json');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,*/*;q=0.9',
  'Accept-Language': 'tr-TR,tr;q=0.9',
};

console.log('\n🚌 ankaradolmus.com scraping başlıyor...\n');

const res  = await fetch('https://ankaradolmus.com', { headers: HEADERS });
const html = await res.text();

// transit-routes-data JSON bloğu
const tagIdx   = html.indexOf('"transit-routes-data"');
if (tagIdx === -1) throw new Error('transit-routes-data etiketi bulunamadı!');
const jsonStart = html.indexOf('>', tagIdx) + 1;
const jsonEnd   = html.indexOf('</script>', jsonStart);
const rawRoutes = JSON.parse(html.slice(jsonStart, jsonEnd).trim());

console.log(`📦 Ham rota sayısı: ${rawRoutes.length}`);

// İşle: gidiş / dönüş tespiti
const seen   = new Map();
const routes = [];

for (const r of rawRoutes) {
  if (!r.path?.length) continue;

  const count = (seen.get(r.name) ?? 0) + 1;
  seen.set(r.name, count);
  const direction = count === 1 ? 'gidis' : 'donus';

  const coordinates = r.path.map(p => [p.lng, p.lat]); // GeoJSON: [lng, lat]

  routes.push({
    name:        r.name,
    direction,
    source:      'ankaradolmus.com',
    color:       r.color ?? null,
    route_code:  r.code  ?? null,
    point_count: coordinates.length,
    coordinates,
    geojson: {
      type: 'Feature',
      properties: {
        name:       r.name,
        direction,
        source:     'ankaradolmus.com',
        color:      r.color ?? null,
        route_code: r.code  ?? null,
      },
      geometry: {
        type:        'LineString',
        coordinates,
      },
    },
  });

  console.log(`  ✅ [${direction}] ${r.name} — ${coordinates.length} nokta`);
}

// Kaydet
const output = {
  metadata: {
    generated_at:  new Date().toISOString(),
    total_routes:  routes.length,
    sources:       ['ankaradolmus.com'],
    format:        'GeoJSON LineString (coordinates: [lng, lat])',
    note:          'dolmusla.com için puppeteer tamamlandığında run-site2.js çalıştırın',
  },
  routes,
};

await fs.writeFile(OUTPUT_FILE, JSON.stringify(output, null, 2), 'utf-8');

const totalPoints = routes.reduce((s, r) => s + r.point_count, 0);

console.log(`
╔══════════════════════════════════════════════════════════╗
║  ✅ ankaradolmus.com Tamamlandı                         ║
╠══════════════════════════════════════════════════════════╣
║  🗺  Rota sayısı  : ${String(routes.length).padEnd(4)} (${routes.length/2} hat × 2 yön)        ║
║  📍 Toplam nokta : ${String(totalPoints).padEnd(7)}                         ║
║  💾 Dosya: ankara-dolmus-rotalari.json                  ║
╚══════════════════════════════════════════════════════════╝`);
