/**
 * PostGIS Kurulum Scripti
 * Prisma migration sonrası çalıştırın: node src/db/setup-postgis.js
 */

import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const MIGRATION_SQL = join(__dirname, '../../prisma/migrations/001_add_postgis_geometry.sql');

async function setupPostGIS() {
  const client = await pool.connect();
  
  try {
    console.log('🗄️  PostGIS kurulumu başlıyor...\n');
    
    // 1. PostGIS extension kontrolü
    const extCheck = await client.query(`
      SELECT extname, extversion 
      FROM pg_extension 
      WHERE extname = 'postgis'
    `);
    
    if (extCheck.rows.length === 0) {
      console.log('📦 PostGIS eklentisi kuruluyor...');
      await client.query('CREATE EXTENSION IF NOT EXISTS postgis;');
      console.log('✅ PostGIS eklentisi kuruldu.\n');
    } else {
      console.log(`✅ PostGIS zaten kurulu. Versiyon: ${extCheck.rows[0].extversion}\n`);
    }
    
    // 2. Geometry sütunlarını ekle
    console.log('📐 routes tablosuna path_geometry sütunu ekleniyor...');
    await client.query(`
      ALTER TABLE routes
      ADD COLUMN IF NOT EXISTS path_geometry geometry(LineString, 4326)
    `);
    
    // 3. Spatial index oluştur
    console.log('🔍 Spatial index oluşturuluyor...');
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_routes_path_geometry
      ON routes USING GIST(path_geometry)
    `);
    
    // 4. route_stops geometry sütunu
    console.log('📍 route_stops tablosuna geom sütunu ekleniyor...');
    await client.query(`
      ALTER TABLE route_stops
      ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)
    `);
    
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_route_stops_geom
      ON route_stops USING GIST(geom)
    `);
    
    // 5. Mevcut lat/lng'den geometry güncelle
    console.log('🔄 Mevcut koordinatlardan geometry güncelleniyor...');
    await client.query(`
      UPDATE route_stops
      SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
      WHERE geom IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL
    `);
    
    // 6. Mevcut GeoJSON'dan geometry güncelle
    console.log('🗺️  GeoJSON verilerinden path_geometry güncelleniyor...');
    await client.query(`
      UPDATE routes
      SET path_geometry = ST_GeomFromGeoJSON(geojson_path::text)
      WHERE path_geometry IS NULL AND geojson_path IS NOT NULL
    `);
    
    // 7. Doğrulama
    const validation = await client.query(`
      SELECT 
        COUNT(*) FILTER (WHERE path_geometry IS NOT NULL) AS routes_with_geometry,
        COUNT(*) AS total_routes
      FROM routes
    `);
    
    const { routes_with_geometry, total_routes } = validation.rows[0];
    console.log(`\n📊 Sonuç: ${routes_with_geometry}/${total_routes} rota geometry verisi var.`);
    console.log('\n✅ PostGIS kurulumu tamamlandı!');
    
  } catch (error) {
    console.error('❌ PostGIS kurulum hatası:', error.message);
    console.error('\n💡 İpucu: Süper kullanıcı yetkiniz yoksa şunu deneyin:');
    console.error('   psql -U postgres -d ankara_dolmus -c "CREATE EXTENSION postgis;"');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

setupPostGIS().catch(process.exit.bind(process, 1));
