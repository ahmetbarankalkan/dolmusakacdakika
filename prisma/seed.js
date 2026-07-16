/**
 * prisma/seed.js
 * Ankara gerçekçi dolmuş test verileri.
 * Kullanım: node prisma/seed.js
 */
import { PrismaClient } from '@prisma/client';
import pg               from 'pg';
import dotenv           from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();
const pool   = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// ─── Gerçekçi Ankara Dolmuş Rotaları ──────────────────────────────────────────
const ROUTES = [
  // ── Hat 1: Kızılay → Çankaya (Gidiş) ─────────────────────────────────────
  {
    name:        'Kızılay - Çankaya',
    direction:   'gidis',
    description: 'Kızılay Güvenpark çıkışından Çankaya Mithatpaşa sonuna kadar',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8597, 39.9334], // Kızılay Güvenpark
        [32.8601, 39.9308], // Ziya Gökalp Cad.
        [32.8613, 39.9279], // Kolej Kavşağı
        [32.8630, 39.9252], // Selanik Cad.
        [32.8641, 39.9229], // Küçükesat
        [32.8657, 39.9204], // Kuğulu Park
        [32.8669, 39.9181], // Tunalı Hilmi
        [32.8678, 39.9158], // Balgat Yönü / Mithatpaşa Son
      ],
    },
    schedules: [
      { start_time: '06:00', end_time: '23:30', frequency_minutes: 8,  day_type: 'weekday' },
      { start_time: '07:00', end_time: '22:30', frequency_minutes: 12, day_type: 'saturday' },
      { start_time: '08:00', end_time: '21:00', frequency_minutes: 18, day_type: 'sunday'   },
    ],
    stops: [
      { stop_name: 'Kızılay Güvenpark',  stop_order: 1, latitude: 39.9334, longitude: 32.8597 },
      { stop_name: 'Ziya Gökalp Cad.',   stop_order: 2, latitude: 39.9308, longitude: 32.8601 },
      { stop_name: 'Kolej Kavşağı',      stop_order: 3, latitude: 39.9279, longitude: 32.8613 },
      { stop_name: 'Küçükesat',          stop_order: 4, latitude: 39.9229, longitude: 32.8641 },
      { stop_name: 'Kuğulu Park',        stop_order: 5, latitude: 39.9204, longitude: 32.8657 },
      { stop_name: 'Tunalı Hilmi',       stop_order: 6, latitude: 39.9181, longitude: 32.8669 },
      { stop_name: 'Mithatpaşa Son',     stop_order: 7, latitude: 39.9158, longitude: 32.8678 },
    ],
  },

  // ── Hat 2: Çankaya → Kızılay (Dönüş) ─────────────────────────────────────
  {
    name:        'Kızılay - Çankaya',
    direction:   'donus',
    description: 'Çankaya Mithatpaşa\'dan Kızılay\'a dönüş',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8678, 39.9158],
        [32.8669, 39.9181],
        [32.8657, 39.9204],
        [32.8641, 39.9229],
        [32.8630, 39.9252],
        [32.8613, 39.9279],
        [32.8601, 39.9308],
        [32.8597, 39.9334],
      ],
    },
    schedules: [
      { start_time: '06:15', end_time: '23:45', frequency_minutes: 8,  day_type: 'weekday' },
      { start_time: '07:15', end_time: '22:45', frequency_minutes: 12, day_type: 'saturday' },
      { start_time: '08:15', end_time: '21:15', frequency_minutes: 18, day_type: 'sunday'   },
    ],
    stops: [
      { stop_name: 'Mithatpaşa Son',     stop_order: 1, latitude: 39.9158, longitude: 32.8678 },
      { stop_name: 'Tunalı Hilmi',       stop_order: 2, latitude: 39.9181, longitude: 32.8669 },
      { stop_name: 'Kuğulu Park',        stop_order: 3, latitude: 39.9204, longitude: 32.8657 },
      { stop_name: 'Küçükesat',          stop_order: 4, latitude: 39.9229, longitude: 32.8641 },
      { stop_name: 'Kolej Kavşağı',      stop_order: 5, latitude: 39.9279, longitude: 32.8613 },
      { stop_name: 'Ziya Gökalp Cad.',   stop_order: 6, latitude: 39.9308, longitude: 32.8601 },
      { stop_name: 'Kızılay Güvenpark',  stop_order: 7, latitude: 39.9334, longitude: 32.8597 },
    ],
  },

  // ── Hat 3: Ulus → Batıkent (Gidiş) ───────────────────────────────────────
  {
    name:        'Ulus - Batıkent',
    direction:   'gidis',
    description: 'Ulus meydanından Batıkent\'e uzanan uzun hat',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8541, 39.9425], // Ulus Meydanı
        [32.8498, 39.9456], // Dışkapı
        [32.8445, 39.9498], // Bağlum Yönü
        [32.8378, 39.9543], // Şentepe Ayrımı
        [32.8289, 39.9581], // Yenimahalle Köprü
        [32.8187, 39.9634], // Batıkent
      ],
    },
    schedules: [
      { start_time: '05:30', end_time: '23:30', frequency_minutes: 10, day_type: 'weekday'  },
      { start_time: '06:30', end_time: '22:30', frequency_minutes: 15, day_type: 'saturday' },
      { start_time: '07:30', end_time: '21:30', frequency_minutes: 20, day_type: 'sunday'   },
    ],
    stops: [
      { stop_name: 'Ulus Meydanı',        stop_order: 1, latitude: 39.9425, longitude: 32.8541 },
      { stop_name: 'Dışkapı',             stop_order: 2, latitude: 39.9456, longitude: 32.8498 },
      { stop_name: 'Şentepe Ayrımı',      stop_order: 3, latitude: 39.9543, longitude: 32.8378 },
      { stop_name: 'Yenimahalle Köprü',   stop_order: 4, latitude: 39.9581, longitude: 32.8289 },
      { stop_name: 'Batıkent Son Durak',  stop_order: 5, latitude: 39.9634, longitude: 32.8187 },
    ],
  },

  // ── Hat 4: Batıkent → Ulus (Dönüş) ───────────────────────────────────────
  {
    name:        'Ulus - Batıkent',
    direction:   'donus',
    description: 'Batıkent\'ten Ulus\'a dönüş',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8187, 39.9634],
        [32.8289, 39.9581],
        [32.8378, 39.9543],
        [32.8445, 39.9498],
        [32.8498, 39.9456],
        [32.8541, 39.9425],
      ],
    },
    schedules: [
      { start_time: '05:45', end_time: '23:45', frequency_minutes: 10, day_type: 'weekday'  },
      { start_time: '06:45', end_time: '22:45', frequency_minutes: 15, day_type: 'saturday' },
    ],
    stops: [
      { stop_name: 'Batıkent Son Durak',  stop_order: 1, latitude: 39.9634, longitude: 32.8187 },
      { stop_name: 'Yenimahalle Köprü',   stop_order: 2, latitude: 39.9581, longitude: 32.8289 },
      { stop_name: 'Şentepe Ayrımı',      stop_order: 3, latitude: 39.9543, longitude: 32.8378 },
      { stop_name: 'Dışkapı',             stop_order: 4, latitude: 39.9456, longitude: 32.8498 },
      { stop_name: 'Ulus Meydanı',        stop_order: 5, latitude: 39.9425, longitude: 32.8541 },
    ],
  },

  // ── Hat 5: Kızılay → Keçiören ─────────────────────────────────────────────
  {
    name:        'Kızılay - Keçiören',
    direction:   'gidis',
    description: 'Kızılay\'dan Keçiören merkeze',
    geojson_path: {
      type: 'LineString',
      coordinates: [
        [32.8597, 39.9334], // Kızılay
        [32.8589, 39.9389], // Ulus Altı
        [32.8598, 39.9452], // Dışkapı Çevre
        [32.8619, 39.9521], // Etlik Cad.
        [32.8641, 39.9598], // Keçiören Merkez
      ],
    },
    schedules: [
      { start_time: '06:00', end_time: '22:00', frequency_minutes: 12, day_type: 'weekday'  },
      { start_time: '07:00', end_time: '21:00', frequency_minutes: 20, day_type: 'saturday' },
    ],
    stops: [
      { stop_name: 'Kızılay',          stop_order: 1, latitude: 39.9334, longitude: 32.8597 },
      { stop_name: 'Ulus Altı',        stop_order: 2, latitude: 39.9389, longitude: 32.8589 },
      { stop_name: 'Etlik Cad.',       stop_order: 3, latitude: 39.9521, longitude: 32.8619 },
      { stop_name: 'Keçiören Merkez', stop_order: 4, latitude: 39.9598, longitude: 32.8641 },
    ],
  },
];

// ─── Ana Seed Fonksiyonu ───────────────────────────────────────────────────────
async function main() {
  const pgClient = await pool.connect();

  try {
    console.log('\n🌱 Seed başlıyor...\n');

    // Mevcut verileri temizle (TRUNCATE ile cascade)
    await pgClient.query('TRUNCATE route_stops, schedules, routes RESTART IDENTITY CASCADE');
    console.log('🧹 Eski veriler temizlendi.');

    for (const rd of ROUTES) {
      const { schedules, stops, geojson_path, ...fields } = rd;

      // Route oluştur — trigger otomatik path_geometry'yi doldurur
      const route = await prisma.route.create({
        data: {
          ...fields,
          geojson_path,
          schedules: { create: schedules },
          stops:     { create: stops    },
        },
      });

      console.log(`  ✅ [${route.id}] ${route.name} (${route.direction})`);
    }

    // İstatistik
    const [rCount, sCount, stCount] = await Promise.all([
      prisma.route.count(),
      prisma.schedule.count(),
      prisma.routeStop.count(),
    ]);

    // Geometry sütunlarını doğrula
    const { rows } = await pgClient.query(
      'SELECT COUNT(*) FILTER (WHERE path_geometry IS NOT NULL) AS r_geom, COUNT(*) AS r_total FROM routes'
    );
    const { r_geom, r_total } = rows[0];

    console.log(`
📊 Seed Özeti:
  Rotalar  : ${rCount}  (geometry doldu: ${r_geom}/${r_total})
  Seferler : ${sCount}
  Duraklar : ${stCount}

✅ Seed tamamlandı!
`);
  } catch (err) {
    console.error('❌ Seed hatası:', err.message);
    throw err;
  } finally {
    pgClient.release();
    await pool.end();
    await prisma.$disconnect();
  }
}

main().catch(() => process.exit(1));
