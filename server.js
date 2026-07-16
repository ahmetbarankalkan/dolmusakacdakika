/**
 * server.js  —  HTTP Sunucusu Giriş Noktası
 * Kullanım: node server.js  |  npm start
 */
import app    from './app.js';
import pool   from './src/lib/db.js';
import prisma from './src/lib/prisma.js';
import dotenv from 'dotenv';

dotenv.config();

const PORT = parseInt(process.env.PORT ?? '3000', 10);

// ── Veritabanı bağlantı testi ─────────────────────────────────────────────────
async function verifyConnections() {
  // PostgreSQL bağlantısı
  const pgClient = await pool.connect();
  try {
    const { rows } = await pgClient.query('SELECT PostGIS_Version() AS v');
    console.log(`📡 PostgreSQL/PostGIS: ${rows[0]?.v?.split(' ')[0] ?? 'bağlandı'}`);
  } finally {
    pgClient.release();
  }

  // Prisma bağlantısı
  await prisma.$connect();
  const count = await prisma.route.count();
  console.log(`🗄️  Prisma: bağlı — ${count} rota veritabanında`);
}

// ── Sunucuyu başlat ───────────────────────────────────────────────────────────
async function startServer() {
  try {
    await verifyConnections();
  } catch (err) {
    console.error('❌ Veritabanı bağlantı hatası:', err.message);
    console.error('   DATABASE_URL doğru mu? .env dosyasını kontrol edin.');
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`
╔══════════════════════════════════════════════════════════╗
║   🚌  Ankara Dolmuş Tahmin API — ÇALIŞIYOR             ║
╠══════════════════════════════════════════════════════════╣
║   🌐  http://localhost:${String(PORT).padEnd(34)}║
║   📍  http://localhost:${PORT}/api/nearby-routes?lat=39.9334&lng=32.8597
║   📊  http://localhost:${PORT}/api/health
╚══════════════════════════════════════════════════════════╝
`);
  });

  // ── Graceful Shutdown ─────────────────────────────────────────────────────
  const shutdown = async (signal) => {
    console.log(`\n⚠️  ${signal} alındı — sunucu kapatılıyor...`);
    server.close(async () => {
      await pool.end();
      await prisma.$disconnect();
      console.log('✅ Tüm bağlantılar temiz kapatıldı.');
      process.exit(0);
    });

    // 10 saniye içinde kapanamazsa zorla kapat
    setTimeout(() => {
      console.error('⏱ Zaman aşımı — zorla kapatılıyor.');
      process.exit(1);
    }, 10_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  // Yakalanmamış hatalar
  process.on('uncaughtException',  (err) => {
    console.error('💥 UncaughtException:', err);
    shutdown('uncaughtException');
  });
  process.on('unhandledRejection', (reason) => {
    console.error('💥 UnhandledRejection:', reason);
    shutdown('unhandledRejection');
  });
}

startServer();
