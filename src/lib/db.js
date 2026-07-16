/**
 * src/lib/db.js
 * Singleton pg.Pool — ham PostGIS sorguları için.
 */
import pg     from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max:                    10,
  idleTimeoutMillis:   30000,
  connectionTimeoutMillis: 3000,
  ssl: process.env.DATABASE_URL?.includes('neon.tech')
    ? { rejectUnauthorized: false }
    : false,
});

pool.on('error', (err) => {
  console.error('🔴 pg.Pool beklenmedik hata:', err.message);
});

export default pool;
