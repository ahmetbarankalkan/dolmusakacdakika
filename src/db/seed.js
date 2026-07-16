/**
 * Veritabanı Seed Scripti
 * Ankara dolmuş rotaları için örnek veri yükler
 * Çalıştır: node src/db/seed.js
 */

import { PrismaClient } from '@prisma/client';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// ============================================================
// Gerçekçi Ankara dolmuş rota verileri (GeoJSON LineString)
// ============================================================
const ANKARA_ROUTES = [
  {
    name: 'Kızılay - Çankaya (Tunalı)',
    direction: 'gidis',
    description: 'Kızılay Güvenpark\'tan Çankaya Tunalı Hilmi Caddesi\'ne',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8597, 39.9334], // Kızılay Güvenpark
        [32.8608, 39.9312], // Opera Meydanı
        [32.8623, 39.9278], // Kolej Kavşağı
        [32.8641, 39.9243], // Atatürk Bulvarı-Tunalı
        [32.8658, 39.9207], // Kuğulu Park
        [32.8672, 39.9172], // Tunalı Hilmi Sonu
      ]
    },
    schedules: [
      { start_time: '06:00', end_time: '23:00', frequency_minutes: 10, day_type: 'weekday' },
      { start_time: '07:00', end_time: '22:00', frequency_minutes: 15, day_type: 'saturday' },
      { start_time: '08:00', end_time: '21:00', frequency_minutes: 20, day_type: 'sunday' },
    ],
    stops: [
      { stop_name: 'Kızılay Güvenpark', stop_order: 1, latitude: 39.9334, longitude: 32.8597 },
      { stop_name: 'Opera Meydanı', stop_order: 2, latitude: 39.9312, longitude: 32.8608 },
      { stop_name: 'Kolej Kavşağı', stop_order: 3, latitude: 39.9278, longitude: 32.8623 },
      { stop_name: 'Kuğulu Park', stop_order: 4, latitude: 39.9207, longitude: 32.8658 },
      { stop_name: 'Tunalı Hilmi', stop_order: 5, latitude: 39.9172, longitude: 32.8672 },
    ]
  },
  {
    name: 'Çankaya - Kızılay (Tunalı)',
    direction: 'donus',
    description: 'Çankaya Tunalı Hilmi\'den Kızılay\'a dönüş',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8672, 39.9172], // Tunalı Hilmi Sonu
        [32.8658, 39.9207], // Kuğulu Park
        [32.8641, 39.9243], // Atatürk Bulvarı-Tunalı
        [32.8623, 39.9278], // Kolej Kavşağı
        [32.8608, 39.9312], // Opera Meydanı
        [32.8597, 39.9334], // Kızılay Güvenpark
      ]
    },
    schedules: [
      { start_time: '06:15', end_time: '23:15', frequency_minutes: 10, day_type: 'weekday' },
      { start_time: '07:15', end_time: '22:15', frequency_minutes: 15, day_type: 'saturday' },
    ],
    stops: [
      { stop_name: 'Tunalı Hilmi Son Durak', stop_order: 1, latitude: 39.9172, longitude: 32.8672 },
      { stop_name: 'Kuğulu Park', stop_order: 2, latitude: 39.9207, longitude: 32.8658 },
      { stop_name: 'Kolej Kavşağı', stop_order: 3, latitude: 39.9278, longitude: 32.8623 },
      { stop_name: 'Kızılay Güvenpark', stop_order: 4, latitude: 39.9334, longitude: 32.8597 },
    ]
  },
  {
    name: 'Ulus - Batıkent',
    direction: 'gidis',
    description: 'Ulus\'tan Batıkent\'e uzanan hat',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8541, 39.9425], // Ulus
        [32.8489, 39.9467], // Dışkapı
        [32.8412, 39.9521], // Şentepe
        [32.8298, 39.9578], // Yenimahalle
        [32.8187, 39.9634], // Batıkent
      ]
    },
    schedules: [
      { start_time: '05:30', end_time: '23:30', frequency_minutes: 8, day_type: 'weekday' },
      { start_time: '06:30', end_time: '22:30', frequency_minutes: 12, day_type: 'saturday' },
    ],
    stops: [
      { stop_name: 'Ulus Meydanı', stop_order: 1, latitude: 39.9425, longitude: 32.8541 },
      { stop_name: 'Dışkapı', stop_order: 2, latitude: 39.9467, longitude: 32.8489 },
      { stop_name: 'Şentepe', stop_order: 3, latitude: 39.9521, longitude: 32.8412 },
      { stop_name: 'Yenimahalle', stop_order: 4, latitude: 39.9578, longitude: 32.8298 },
      { stop_name: 'Batıkent Son Durak', stop_order: 5, latitude: 39.9634, longitude: 32.8187 },
    ]
  },
  {
    name: 'Kızılay - Keçiören',
    direction: 'gidis',
    description: 'Kızılay\'dan Keçiören\'e güzergah',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8597, 39.9334], // Kızılay
        [32.8589, 39.9389], // Ulus
        [32.8601, 39.9452], // Dışkapı
        [32.8624, 39.9523], // Etlik
        [32.8645, 39.9601], // Keçiören
      ]
    },
    schedules: [
      { start_time: '06:00', end_time: '22:00', frequency_minutes: 12, day_type: 'weekday' },
      { start_time: '07:00', end_time: '21:00', frequency_minutes: 20, day_type: 'weekend' },
    ],
    stops: [
      { stop_name: 'Kızılay', stop_order: 1, latitude: 39.9334, longitude: 32.8597 },
      { stop_name: 'Ulus', stop_order: 2, latitude: 39.9389, longitude: 32.8589 },
      { stop_name: 'Etlik', stop_order: 3, latitude: 39.9523, longitude: 32.8624 },
      { stop_name: 'Keçiören', stop_order: 4, latitude: 39.9601, longitude: 32.8645 },
    ]
  },
];

async function seed() {
  const pgClient = await pool.connect();
  
  try {
    console.log('🌱 Veritabanı seed başlıyor...\n');
    
    // Mevcut test verilerini temizle
    console.log('🧹 Eski veriler temizleniyor...');
    await prisma.routeStop.deleteMany({});
    await prisma.schedule.deleteMany({});
    await prisma.route.deleteMany({});
    
    for (const routeData of ANKARA_ROUTES) {
      const { schedules, stops, ...routeFields } = routeData;
      
      // Rotayı oluştur
      const route = await prisma.route.create({
        data: {
          ...routeFields,
          schedules: {
            create: schedules,
          },
          stops: {
            create: stops,
          },
        },
      });
      
      console.log(`✅ Rota oluşturuldu: ${route.name} (ID: ${route.id})`);
      
      // GeoJSON'dan PostGIS geometry güncelle
      await pgClient.query(`
        UPDATE routes
        SET path_geometry = ST_GeomFromGeoJSON($1)
        WHERE id = $2
      `, [JSON.stringify(routeData.geojson_path), route.id]);
      
      // Durak geometrilerini güncelle
      await pgClient.query(`
        UPDATE route_stops
        SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
        WHERE route_id = $1
      `, [route.id]);
    }
    
    // İstatistikler
    const counts = await prisma.$transaction([
      prisma.route.count(),
      prisma.schedule.count(),
      prisma.routeStop.count(),
    ]);
    
    console.log('\n📊 Seed Özeti:');
    console.log(`  - Rotalar:  ${counts[0]}`);
    console.log(`  - Seferler: ${counts[1]}`);
    console.log(`  - Duraklar: ${counts[2]}`);
    console.log('\n✅ Seed tamamlandı!');
    
  } catch (error) {
    console.error('❌ Seed hatası:', error);
    throw error;
  } finally {
    pgClient.release();
    await pool.end();
    await prisma.$disconnect();
  }
}

seed().catch(process.exit.bind(process, 1));
