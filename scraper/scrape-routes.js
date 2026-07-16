#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * Ankara Dolmuş Rota Scraper — v2.0
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Kaynak 1: ankaradolmus.com
 *   Strateji: Puppeteer yok — sayfa HTML'sinde gömülü JSON
 *   <script id="transit-routes-data" type="application/json">
 *   Format: [{id, name, code, color, path:[{lat,lng}]}]
 *
 * Kaynak 2: dolmusla.com
 *   Strateji: Puppeteer (Nuxt SPA, JS ile yükleniyor)
 *   Adım 1: Ana sayfadan slug listesi çek
 *   Adım 2: Her slug için /hat/[slug] sayfasını aç → Leaflet polyline koordinatlarını yakala
 *
 * Çıktı: ankara-dolmus-rotalari.json
 *   [{
 *     "name": "BALGAT, 100. YIL",
 *     "direction": "gidis",
 *     "source": "ankaradolmus.com",
 *     "color": "#ec4899",
 *     "coordinates": [[32.8597, 39.9334], ...]   ← [lng, lat] (GeoJSON standart)
 *   }]
 *
 * ═══════════════════════════════════════════════════════════════════════════
 */

import puppeteer   from 'puppeteer';
import * as cheerio from 'cheerio';
import fetch       from 'node-fetch';
import fs          from 'fs/promises';
import path        from 'path';
import { fileURLToPath } from 'url';

const __dirname   = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_FILE = path.join(__dirname, 'ankara-dolmus-rotalari.json');

// ── Genel Sabitler ─────────────────────────────────────────────────────────────
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
    'AppleWebKit/537.36 (KHTML, like Gecko) ' +
    'Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
};

/** Belirli ms bekle */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/** Güzel log */
const log = {
  info:  (...a) => console.log('ℹ️ ', ...a),
  ok:    (...a) => console.log('✅ ', ...a),
  warn:  (...a) => console.warn('⚠️ ', ...a),
  err:   (...a) => console.error('❌ ', ...a),
  step:  (...a) => console.log('\n🔷', ...a),
};

// ═══════════════════════════════════════════════════════════════════════════════
// KAYNAK 1: ankaradolmus.com
// HTML içindeki <script id="transit-routes-data"> bloğunu parse et
// Puppeteer gerekmez — saf HTTP fetch + regex yeterli.
// ═══════════════════════════════════════════════════════════════════════════════
async function scrapeAnkaraDolmus() {
  log.step('KAYNAK 1: ankaradolmus.com');

  const url  = 'https://ankaradolmus.com';
  log.info(`GET ${url}`);

  const res  = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${url}`);

  const html = await res.text();
  const $    = cheerio.load(html);

  // <script id="transit-routes-data" type="application/json">
  const raw  = $('#transit-routes-data').text().trim();
  if (!raw) {
    log.warn('transit-routes-data script etiketi bulunamadı — sayfa yapısı değişmiş olabilir.');
    return [];
  }

  let rawRoutes;
  try {
    rawRoutes = JSON.parse(raw);
  } catch (e) {
    throw new Error(`JSON parse hatası — transit-routes-data: ${e.message}`);
  }

  log.info(`Ham rota sayısı: ${rawRoutes.length}`);

  /*
   * Her giriş formatı:
   *   { id, name, code, color, path: [{lat, lng}, ...] }
   *
   * Aynı isimle 2 kayıt (id:118 ve id:119) = gidiş / dönüş.
   * İlk tekrar → "gidis", ikinci → "donus"
   */
  const seen   = new Map(); // name → count
  const routes = [];

  for (const r of rawRoutes) {
    if (!r.path?.length) {
      log.warn(`Koordinatsız rota atlandı: ${r.name}`);
      continue;
    }

    const count = (seen.get(r.name) ?? 0) + 1;
    seen.set(r.name, count);
    const direction = count === 1 ? 'gidis' : 'donus';

    // GeoJSON koordinat sırası: [longitude, latitude]
    const coordinates = r.path.map(p => [p.lng, p.lat]);

    routes.push({
      name:        r.name,
      direction,
      source:      'ankaradolmus.com',
      color:       r.color ?? null,
      route_code:  r.code  ?? null,
      point_count: coordinates.length,
      coordinates,
    });
  }

  log.ok(`ankaradolmus.com: ${routes.length} rota işlendi.`);
  return routes;
}

// ═══════════════════════════════════════════════════════════════════════════════
// KAYNAK 2: dolmusla.com
// Nuxt SSR SPA — koordinatlar client-side JS ile yükleniyor.
// Puppeteer ile:
//   1) Ana sayfadan slug listesi çek (SSR HTML içinde __NUXT_DATA__)
//   2) Her hat sayfasını aç (/hat/[slug])
//   3) Leaflet map nesnesi içindeki polyline koordinatlarını intercept et
// ═══════════════════════════════════════════════════════════════════════════════
async function scrapeDolmusla() {
  log.step('KAYNAK 2: dolmusla.com (Puppeteer)');

  let browser;
  const routes = [];

  try {
    browser = await puppeteer.launch({
      headless:        'new',
      args:            ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      defaultViewport: { width: 1280, height: 800 },
    });

    // ── Adım 1: Slug listesini al ──────────────────────────────────────────────
    const slugs = await extractSlugsFromHomepage(browser);
    log.info(`dolmusla.com: ${slugs.length} slug bulundu.`);

    if (slugs.length === 0) {
      log.warn('Slug listesi boş — dolmusla.com atlanıyor.');
      return [];
    }

    // ── Adım 2: Her rota sayfasını işle ───────────────────────────────────────
    for (let i = 0; i < slugs.length; i++) {
      const { slug, routename } = slugs[i];
      log.info(`[${i + 1}/${slugs.length}] ${routename} (${slug})`);

      try {
        const coords = await extractRouteCoordinates(browser, slug);
        if (!coords || coords.length < 2) {
          log.warn(`  Koordinat yok — atlandı: ${slug}`);
          continue;
        }

        // dolmusla.com tek rota sayfası = bir hat (gidiş+dönüş ayrımı yok)
        routes.push({
          name:        routename,
          direction:   'belirsiz',
          source:      'dolmusla.com',
          color:       null,
          route_code:  slug,
          point_count: coords.length,
          coordinates: coords,
        });

        log.ok(`  ${coords.length} koordinat: ${routename}`);
      } catch (err) {
        log.err(`  Rota hatası (${slug}): ${err.message}`);
      }

      // Rate limiting — sunucuya saygılı ol
      await sleep(1200 + Math.random() * 800);
    }

  } finally {
    if (browser) await browser.close();
  }

  log.ok(`dolmusla.com: ${routes.length} rota işlendi.`);
  return routes;
}

// ── Yardımcı: dolmusla.com ana sayfasından slug listesi ───────────────────────
async function extractSlugsFromHomepage(browser) {
  const page = await browser.newPage();
  await page.setUserAgent(HEADERS['User-Agent']);

  try {
    await page.goto('https://www.dolmusla.com', {
      waitUntil: 'domcontentloaded',
      timeout:   20_000,
    });

    // __NUXT_DATA__ içindeki slug+routename çiftlerini çek
    const slugs = await page.evaluate(() => {
      const el  = document.querySelector('#__NUXT_DATA__');
      if (!el) return [];

      let data;
      try { data = JSON.parse(el.textContent); }
      catch { return []; }

      // __NUXT_DATA__ düz array'dir.
      // {slug: "balgat-100-yil", routename: "BALGAT, 100. YIL"} şeklindeki
      // nesneleri bul. slug değeri tire içeren string olmalı (sayı değil).
      const results = [];
      for (const item of data) {
        if (
          item &&
          typeof item === 'object' &&
          typeof item.slug === 'string' &&
          item.slug.includes('-') &&          // "balgat-100-yil" gibi
          typeof item.routename === 'string' &&
          item.routename.length > 2
        ) {
          results.push({ slug: item.slug, routename: item.routename });
        }
      }
      return results;
    });

    return slugs;
  } finally {
    await page.close();
  }
}

// ── Yardımcı: dolmusla.com rota sayfasından koordinatlar ──────────────────────
async function extractRouteCoordinates(browser, slug) {
  const page = await browser.newPage();
  await page.setUserAgent(HEADERS['User-Agent']);

  // Network isteklerini izle — API çağrısını yakala
  const capturedCoords = [];

  await page.setRequestInterception(true);
  page.on('request', req => req.continue());

  // API yanıtlarını intercept et
  page.on('response', async (response) => {
    const url = response.url();

    // dolmusla.com'un kendi API'sini veya koordinat içeren JSON'ları yakala
    if (
      (url.includes('/api/') || url.includes('route') || url.includes('hat')) &&
      response.headers()['content-type']?.includes('json')
    ) {
      try {
        const json = await response.json();
        const coords = extractCoordsFromJson(json);
        if (coords.length > 0) capturedCoords.push(...coords);
      } catch { /* ignore */ }
    }
  });

  try {
    await page.goto(`https://www.dolmusla.com/hat/${slug}`, {
      waitUntil: 'networkidle2',
      timeout:   25_000,
    });

    // Leaflet haritasının yüklenmesini bekle
    await page.waitForSelector('#map, .leaflet-container, [class*="map"]', {
      timeout: 10_000,
    }).catch(() => { /* harita yüklenmediyse devam */ });

    await sleep(2000); // JS animasyonların tamamlanması için

    // Yöntem 1: Network isteklerinden alınan koordinatlar
    if (capturedCoords.length > 0) {
      return deduplicateCoords(capturedCoords);
    }

    // Yöntem 2: window.L (Leaflet) nesnesi üzerinden polyline koordinatları
    const leafletCoords = await page.evaluate(() => {
      if (!window.L) return [];

      // Leaflet instance'larını tara
      const mapKeys = Object.keys(window).filter(k =>
        k.startsWith('map') || window[k] instanceof window.L?.Map
      );

      const allCoords = [];

      // Tüm Leaflet layer'larına eriş
      document.querySelectorAll('.leaflet-container').forEach(el => {
        try {
          const mapObj = el._leaflet_map ?? el._leaflet;
          if (!mapObj) return;

          mapObj.eachLayer(layer => {
            if (layer.getLatLngs) {
              const lls = layer.getLatLngs();
              const flat = Array.isArray(lls[0]) ? lls.flat() : lls;
              flat.forEach(ll => {
                if (ll.lat && ll.lng) allCoords.push([ll.lng, ll.lat]);
              });
            }
          });
        } catch { /* ignore */ }
      });

      return allCoords;
    });

    if (leafletCoords.length > 0) {
      return deduplicateCoords(leafletCoords);
    }

    // Yöntem 3: Sayfa HTML'sinden koordinat pattern'ı ara
    const htmlCoords = await page.evaluate(() => {
      const text  = document.documentElement.innerHTML;
      const regex = /\[?\s*(-?\d+\.\d{4,})\s*,\s*(-?\d+\.\d{4,})\s*\]?/g;
      const coords = [];
      let   match;

      while ((match = regex.exec(text)) !== null) {
        const a = parseFloat(match[1]);
        const b = parseFloat(match[2]);

        // Ankara bounding box kontrolü
        const isAnkara = (lat, lng) =>
          lat >= 39.5 && lat <= 40.3 && lng >= 32.3 && lng <= 33.3;

        if (isAnkara(a, b))      coords.push([b, a]); // [lng, lat]
        else if (isAnkara(b, a)) coords.push([a, b]); // [lng, lat]
      }

      return coords;
    });

    return deduplicateCoords(htmlCoords);

  } catch (err) {
    log.warn(`  Sayfa yüklenemedi: ${slug} — ${err.message}`);
    return [];
  } finally {
    await page.close();
  }
}

// ── Yardımcı: JSON içinden koordinat dizileri bul ─────────────────────────────
function extractCoordsFromJson(obj, depth = 0) {
  if (depth > 8) return [];
  const coords = [];

  if (Array.isArray(obj)) {
    // [{lat, lng}] formatı
    if (obj.length > 0 && obj[0]?.lat !== undefined && obj[0]?.lng !== undefined) {
      return obj
        .filter(p => isAnkaraCoord(p.lat, p.lng))
        .map(p => [p.lng, p.lat]);
    }
    // [[lat, lng]] formatı
    if (obj.length > 0 && Array.isArray(obj[0]) && obj[0].length === 2) {
      const [a, b] = obj[0];
      if (isAnkaraCoord(a, b)) return obj.filter(p => isAnkaraCoord(p[0], p[1])).map(p => [p[1], p[0]]);
      if (isAnkaraCoord(b, a)) return obj.filter(p => isAnkaraCoord(p[1], p[0])).map(p => [p[0], p[1]]);
    }
    for (const item of obj) {
      coords.push(...extractCoordsFromJson(item, depth + 1));
    }
  } else if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) {
      coords.push(...extractCoordsFromJson(v, depth + 1));
    }
  }

  return coords;
}

/** Ankara bounding box kontrolü */
function isAnkaraCoord(lat, lng) {
  return lat >= 39.5 && lat <= 40.3 && lng >= 32.3 && lng <= 33.3;
}

/** Tekrar eden koordinatları kaldır (hassasiyet: 6 ondalık) */
function deduplicateCoords(coords) {
  const seen = new Set();
  return coords.filter(([lng, lat]) => {
    const key = `${lng.toFixed(6)},${lat.toFixed(6)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// GeoJSON Çıktı Oluşturma
// ═══════════════════════════════════════════════════════════════════════════════
function buildOutput(allRoutes) {
  // Her rota için clean GeoJSON LineString formatı
  return allRoutes.map(r => ({
    name:        r.name,
    direction:   r.direction,
    source:      r.source,
    color:       r.color,
    route_code:  r.route_code,
    point_count: r.point_count,
    coordinates: r.coordinates,
    // Bonus: GeoJSON feature formatı
    geojson: {
      type:       'Feature',
      properties: {
        name:       r.name,
        direction:  r.direction,
        source:     r.source,
        color:      r.color,
        route_code: r.route_code,
      },
      geometry: {
        type:        'LineString',
        coordinates: r.coordinates,
      },
    },
  }));
}

// ═══════════════════════════════════════════════════════════════════════════════
// İstatistik Raporu
// ═══════════════════════════════════════════════════════════════════════════════
function printStats(routes) {
  const bySource = routes.reduce((acc, r) => {
    acc[r.source] = (acc[r.source] ?? 0) + 1;
    return acc;
  }, {});

  const totalPoints = routes.reduce((s, r) => s + r.point_count, 0);

  console.log(`
╔══════════════════════════════════════════════════════════════╗
║           Scraping Tamamlandı — Özet Rapor                  ║
╠══════════════════════════════════════════════════════════════╣`);

  for (const [src, count] of Object.entries(bySource)) {
    console.log(`║  📡 ${src.padEnd(30)} ${String(count).padStart(4)} rota       ║`);
  }

  console.log(`╠══════════════════════════════════════════════════════════════╣
║  🗺  Toplam rota    : ${String(routes.length).padStart(4)}                              ║
║  📍 Toplam nokta   : ${String(totalPoints).padStart(7)}                           ║
║  💾 Çıktı dosyası  : ankara-dolmus-rotalari.json             ║
╚══════════════════════════════════════════════════════════════╝`);
}

// ═══════════════════════════════════════════════════════════════════════════════
// ANA AKIŞ
// ═══════════════════════════════════════════════════════════════════════════════
async function main() {
  console.log(`
╔══════════════════════════════════════════════════════════════╗
║   🚌  Ankara Dolmuş Rota Scraper — v2.0                    ║
║   Kaynaklar: ankaradolmus.com + dolmusla.com               ║
╚══════════════════════════════════════════════════════════════╝
`);

  const allRoutes = [];
  const errors    = [];

  // ── Kaynak 1: ankaradolmus.com (hızlı, puppeteer yok) ────────────────────
  try {
    const r1 = await scrapeAnkaraDolmus();
    allRoutes.push(...r1);
  } catch (err) {
    log.err(`ankaradolmus.com hatası: ${err.message}`);
    errors.push({ source: 'ankaradolmus.com', error: err.message });
  }

  // ── Kaynak 2: dolmusla.com (Puppeteer gerekli) ────────────────────────────
  try {
    const r2 = await scrapeDolmusla();
    allRoutes.push(...r2);
  } catch (err) {
    log.err(`dolmusla.com hatası: ${err.message}`);
    errors.push({ source: 'dolmusla.com', error: err.message });
  }

  if (allRoutes.length === 0) {
    log.err('Hiç rota çekilemedi. Lütfen internet bağlantısını ve puppeteer kurulumunu kontrol edin.');
    process.exit(1);
  }

  // ── Çıktı dosyası ─────────────────────────────────────────────────────────
  const output = {
    metadata: {
      generated_at:   new Date().toISOString(),
      total_routes:   allRoutes.length,
      sources:        ['ankaradolmus.com', 'dolmusla.com'],
      format:         'GeoJSON LineString (coordinates: [lng, lat])',
      errors:         errors.length > 0 ? errors : undefined,
    },
    routes: buildOutput(allRoutes),
  };

  await fs.writeFile(OUTPUT_FILE, JSON.stringify(output, null, 2), 'utf-8');

  printStats(allRoutes);
  log.ok(`Dosya kaydedildi: ${OUTPUT_FILE}`);
}

main().catch(err => {
  console.error('💥 Kritik hata:', err);
  process.exit(1);
});
