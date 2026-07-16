/**
 * PostGIS Sorgu Test Scripti
 * Servisi gerçek bir veritabanı olmadan test etmek için
 * Çalıştır: node src/tests/query-demo.js
 *
 * Bu dosya, üretilen SQL sorgusunu ve beklenen sonuçları gösterir.
 */

import { findNearestRoute, getNextDeparture } from '../services/routeSearchService.js';
import dotenv from 'dotenv';

dotenv.config();

// ============================================================
// TEST SENARYOLARI
// ============================================================
const TEST_CASES = [
  {
    name: '✅ Kızılay merkezi (rota yakınında)',
    lat: 39.9334,
    lng: 32.8597,
    expected: 'found',
  },
  {
    name: '✅ Tunalı Hilmi yakını',
    lat: 39.9207,
    lng: 32.8658,
    expected: 'found',
  },
  {
    name: '❌ Çok uzak nokta (Sincan)',
    lat: 39.9712,
    lng: 32.5834,
    expected: 'not_found',
  },
  {
    name: '❓ Sınır durumu (~480m civarı)',
    lat: 39.9380,
    lng: 32.8700,
    expected: 'maybe',
  },
];

async function runTests() {
  console.log('🧪 Dolmuş Rota Arama Testi\n');
  console.log('=' .repeat(60));

  for (const testCase of TEST_CASES) {
    console.log(`\n📍 Test: ${testCase.name}`);
    console.log(`   Koordinat: (${testCase.lat}, ${testCase.lng})`);

    try {
      const result = await findNearestRoute(testCase.lat, testCase.lng);

      if (result.found) {
        const route = result.nearest_route;
        console.log(`   ✅ Rota Bulundu: "${route.name}"`);
        console.log(`   📏 Mesafe: ${route.distance_label}`);
        console.log(`   🎯 En Yakın Nokta: (${route.closest_point.latitude.toFixed(6)}, ${route.closest_point.longitude.toFixed(6)})`);
        console.log(`   📊 Rota İlerlemesi: %${route.route_progress_percent}`);
        if (route.schedules?.length > 0) {
          const s = route.schedules[0];
          console.log(`   🕐 Sefer: ${s.start_time}-${s.end_time}, her ${s.frequency_minutes} dakikada bir`);
        }
        if (result.alternatives?.length > 0) {
          console.log(`   🔄 Alternatif: "${result.alternatives[0].name}" (${result.alternatives[0].distance_label})`);
        }
      } else {
        console.log(`   ❌ ${result.message}`);
        if (result.nearest_route) {
          const nr = result.nearest_route;
          console.log(`   📍 En yakın rota: "${nr.name}" (${nr.distance_label})`);
        }
      }

    } catch (error) {
      console.log(`   💥 Hata: ${error.message}`);
    }

    console.log('   ' + '-'.repeat(56));
  }

  console.log('\n✅ Testler tamamlandı.\n');
  process.exit(0);
}

runTests().catch(err => {
  console.error('Test çalıştırılamadı:', err.message);
  console.error('Veritabanı bağlantısı aktif mi? .env dosyasını kontrol edin.');
  process.exit(1);
});
