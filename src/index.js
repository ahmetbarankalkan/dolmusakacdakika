/**
 * Ankara Dolmuş Tahmin Uygulaması
 * Ana Express.js Sunucusu
 */

import express from 'express';
import dotenv from 'dotenv';
import routeRouter from './routes/routeRouter.js';
import { pool } from './services/routeSearchService.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// MIDDLEWARE
// ============================================================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// CORS (geliştirme için)
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  next();
});

// İstek loglama
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// ============================================================
// ROTALAR
// ============================================================
app.use('/api/routes', routeRouter);

// Sağlık kontrolü
app.get('/health', async (req, res) => {
  try {
    const client = await pool.connect();
    const result = await client.query('SELECT PostGIS_Version() AS postgis_version');
    client.release();
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      postgis: result.rows[0]?.postgis_version || 'N/A',
      database: 'connected',
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      error: error.message,
    });
  }
});

// Ana endpoint bilgisi
app.get('/', (req, res) => {
  res.json({
    app: 'Ankara Dolmuş Tahmin API',
    version: '1.0.0',
    endpoints: {
      health: 'GET  /health',
      routes: {
        list:          'GET  /api/routes',
        detail:        'GET  /api/routes/:id',
        search_get:    'GET  /api/routes/search?lat=39.9334&lng=32.8597',
        search_post:   'POST /api/routes/search  { latitude, longitude }',
        next_departure:'GET  /api/routes/:id/next-departure?day_type=weekday',
      },
    },
    example: {
      description: 'Kızılay\'daki kullanıcı için en yakın dolmuşu bul',
      request: 'POST /api/routes/search',
      body: { latitude: 39.9334, longitude: 32.8597 },
    },
  });
});

// 404 yakalama
app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Endpoint bulunamadı' });
});

// Hata yakalayıcı
app.use((err, req, res, next) => {
  console.error('Yakalanmamış hata:', err);
  res.status(500).json({ success: false, error: 'Sunucu hatası', detail: err.message });
});

// ============================================================
// SUNUCUYU BAŞLAT
// ============================================================
const server = app.listen(PORT, () => {
  console.log('\n🚌 Ankara Dolmuş Tahmin API başlatıldı');
  console.log(`🌐 Adres:  http://localhost:${PORT}`);
  console.log(`📊 Sağlık: http://localhost:${PORT}/health`);
  console.log(`🗺️  Arama:  http://localhost:${PORT}/api/routes/search?lat=39.9334&lng=32.8597\n`);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('\n🛑 Sunucu kapatılıyor...');
  server.close(async () => {
    await pool.end();
    console.log('✅ Tüm bağlantılar kapatıldı.');
    process.exit(0);
  });
});

export default app;
