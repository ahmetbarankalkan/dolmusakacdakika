#!/usr/bin/env node
/**
 * scraper/import-to-db.js
 * ═══════════════════════════════════════════════════════════════════════════
 * ankara-dolmus-rotalari.json → Neon PostgreSQL (PostGIS)
 *
 * Yapılan işlemler:
 *   1. ankara-dolmus-rotalari.json dosyasını oku
 *   2. Her rotayı routes tablosuna upsert et (UNIQUE name+direction)
 *   3. Koordinatları GeoJSON LineString olarak geojson_path'e yaz
 *   4. PostGIS trigger otomatik olarak path_geometry kolonunu dolduracak
 * ═══════════════════════════════════════════════════════════════════════════
 */

import pg   from 'pg';
import fs   from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require   = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// .env dosyasını ana dizinden oku
const envPath = path.join(__dirname, '..', '.env');
try {
  const env = await fs.readFile(envPath, 'utf-8');
  env.split('\n').forEach(line => {
    const [k, ...v] = line.split('=');
    if (k?.trim() && !process.env[k.trim()]) {
      process.env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
    }
  });
} catch { /* .env yok */ }

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('❌ DATABASE_URL bulunamadı. .env dosyasını kontrol edin.');
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  max:              5,
  ssl: DATABASE_URL.includes('neon.tech') ? { rejectUnauthorized: false } : false,
});

const log = {
  info:  (...a) => console.log('ℹ️ ', ...a),
  ok:    (...a) => console.log('✅ ', ...a),
  warn:  (...a) => console.warn('⚠️ ', ...a),
  err:   (...a) => console.error('❌ ', ...a),
};

async function importRoutes() {
  const inputFile = path.join(__dirname, 'ankara-dolmus-rotalari.json');

  log.info(`Dosya okunuyor: ${inputFile}`);
  let data;
  try {
    const raw = await fs.readFile(inputFile, 'utf-8');
    data = JSON.parse(raw);
  } catch (e) {
    log.err(`Dosya okunamadı: ${e.message}`);
    log.err('Önce scraper\'ı çalıştırın: npm run scrape');
    process.exit(1);
  }

  const routes = data.routes ?? [];
  log.info(`${routes.length} rota bulundu — veritabanına yükleniyor...`);

  const client = await pool.connect();
  let inserted = 0;
  let updated  = 0;
  let skipped  = 0;

  try {
    await client.query('BEGIN');

    for (const route of routes) {
      if (!route.coordinates?.length) {
        log.warn(`Koordinatsız rota atlandı: ${route.name}`);
        skipped++;
        continue;
      }

      // GeoJSON LineString oluştur
      const geojson = {
        type: 'LineString',
        coordinates: route.coordinates,
      };

      // UPSERT — UNIQUE(name, direction)
      const result = await client.query(
        `INSERT INTO routes (name, direction, description, geojson_path, is_active, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, true, NOW())
         ON CONFLICT (name, direction)
         DO UPDATE SET
           geojson_path = EXCLUDED.geojson_path,
           description  = COALESCE(EXCLUDED.description, routes.description),
           updated_at   = NOW()
         RETURNING id, xmax`,
        [
          route.name,
          route.direction === 'gidis' ? 'gidis' : route.direction === 'donus' ? 'donus' : 'gidis',
          `Kaynak: ${route.source}`,
          JSON.stringify(geojson),
        ]
      );

      const row = result.rows[0];
      if (parseInt(row.xmax) === 0) {
        inserted++;
        log.info(`  ➕ Eklendi  : ${route.name} (${route.direction})`);
      } else {
        updated++;
        log.info(`  🔄 Güncellendi: ${route.name} (${route.direction})`);
      }
    }

    await client.query('COMMIT');

  } catch (err) {
    await client.query('ROLLBACK');
    log.err(`Veritabanı hatası: ${err.message}`);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }

  console.log(`
╔══════════════════════════════════════════════════════════╗
║  📊 Import Özeti                                        ║
╠══════════════════════════════════════════════════════════╣
║  ➕ Eklenen   : ${String(inserted).padStart(4)}                               ║
║  🔄 Güncellenen: ${String(updated).padStart(4)}                               ║
║  ⚠️  Atlanan  : ${String(skipped).padStart(4)}                               ║
╚══════════════════════════════════════════════════════════╝`);

  log.ok('Import tamamlandı!');
}

importRoutes().catch(err => {
  console.error('💥 Kritik hata:', err.message);
  process.exit(1);
});
