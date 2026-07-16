/**
 * prisma/run-migration.js
 * PostGIS trigger migration'ı çalıştıran yardımcı script.
 * Kullanım: node prisma/run-migration.js
 */
import pg   from 'pg';
import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SQL_FILE  = path.join(__dirname, 'migrations', '001_postgis_triggers.sql');

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  const client = await pool.connect();
  try {
    console.log('🔧 PostGIS migration başlıyor...');
    const sql = fs.readFileSync(SQL_FILE, 'utf8');
    await client.query(sql);
    console.log('✅ Migration tamamlandı.');
  } catch (err) {
    console.error('❌ Migration hatası:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
