// Test: ankaradolmus.com'dan ham veri çek
import fetch from 'node-fetch';

const res  = await fetch('https://ankaradolmus.com', {
  headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
});
const html = await res.text();

// <script id="transit-routes-data" type="application/json">
const start = html.indexOf('"transit-routes-data"');
if (start === -1) { console.log('❌ transit-routes-data bulunamadı'); process.exit(1); }

const jsonStart = html.indexOf('>', start) + 1;
const jsonEnd   = html.indexOf('</script>', jsonStart);
const raw       = html.slice(jsonStart, jsonEnd).trim();

const routes = JSON.parse(raw);
console.log(`✅ TOPLAM ROTA: ${routes.length}`);

const seen = new Map();
routes.forEach(r => {
  const c = (seen.get(r.name) ?? 0) + 1;
  seen.set(r.name, c);
  const dir = c === 1 ? 'gidis' : 'donus';
  console.log(`  [${dir}] ${r.name} — ${r.path.length} nokta — ${r.color}`);
});
