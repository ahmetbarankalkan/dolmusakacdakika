/**
 * ============================================================
 * KONUMA DAYALI DOLMUŞ ROTA ARAMA MOToru
 * PostGIS ST_DistanceSphere ve ST_ClosestPoint kullanır
 * ============================================================
 *
 * Algoritma:
 * 1. Kullanıcı koordinatını PostgreSQL Point geometrisine dönüştür
 * 2. Her aktif rotanın LineString'ine olan en yakın noktayı bul (ST_ClosestPoint)
 * 3. Kullanıcı ile en yakın nokta arasındaki mesafeyi hesapla (ST_DistanceSphere)
 * 4. Tüm rotaları mesafeye göre sırala
 * 5. En yakın rota 500m içindeyse döndür, değilse hata mesajı üret
 */

import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

// Singleton pool - connection reuse
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,              // maksimum bağlantı sayısı
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// ============================================================
// SABITLER
// ============================================================
const MAX_DISTANCE_METERS = 500; // Maksimum kabul edilebilir mesafe

// ============================================================
// ANA FONKSİYON: En yakın rotayı bul
// ============================================================

/**
 * Verilen koordinatlara en yakın aktif dolmuş rotasını bulur.
 *
 * @param {number} latitude  - Kullanıcı enlemi (örn: 39.9334)
 * @param {number} longitude - Kullanıcı boylamı (örn: 32.8597)
 * @returns {Promise<RouteSearchResult>}
 */
export async function findNearestRoute(latitude, longitude) {
  // Giriş doğrulama
  validateCoordinates(latitude, longitude);

  const client = await pool.connect();

  try {
    /*
     * ──────────────────────────────────────────────────────
     * ANA PostGIS SQL SORGUSU
     * ──────────────────────────────────────────────────────
     *
     * Kullanılan PostGIS fonksiyonları:
     *
     * • ST_SetSRID(ST_MakePoint(lon, lat), 4326)
     *     Kullanıcı koordinatından WGS84 Point geometrisi oluşturur.
     *     NOT: MakePoint(longitude, latitude) sıralamasına dikkat!
     *
     * • ST_ClosestPoint(line, point)
     *     LineString (rota yolu) üzerindeki, verilen noktaya
     *     en yakın koordinatı döndürür.
     *     Rota üzerinde hangi noktada inilmeli/binilmeli sorusunu cevaplar.
     *
     * • ST_DistanceSphere(geom1, geom2)
     *     İki nokta arasındaki yüzey mesafesini metre cinsinden hesaplar.
     *     Dünya'nın küreselliğini hesaba katar (≈ WGS84 elipsoidi).
     *     ST_Distance'dan daha hızlı ama biraz daha az hassastır.
     *     Alternatif: ST_Distance(geom1::geography, geom2::geography)
     *
     * • ST_AsGeoJSON(geom)
     *     Geometry nesnesini standart GeoJSON formatına çevirir.
     *
     * Sorgu Akışı:
     * 1. user_point CTE: Kullanıcı konumunu bir kez hesapla (reuse)
     * 2. route_distances CTE: Her rota için mesafe ve en yakın noktayı hesapla
     * 3. Ana SELECT: Sadece aktif rotaları al, mesafeye göre sırala, ilk 3'ü getir
     */

    const query = `
      WITH user_point AS (
        -- 1. Kullanıcı koordinatını PostGIS geometry'e dönüştür
        SELECT ST_SetSRID(
          ST_MakePoint($1, $2),   -- MakePoint(longitude, latitude) !
          4326                     -- SRID: WGS84
        ) AS geom
      ),

      route_distances AS (
        -- 2. Her rota için mesafe hesapla
        SELECT
          r.id,
          r.name,
          r.direction,
          r.description,
          r.geojson_path,

          -- En yakın nokta: LineString üzerinde kullanıcıya en yakın koordinat
          ST_ClosestPoint(
            r.path_geometry,
            (SELECT geom FROM user_point)
          ) AS closest_point_geom,

          -- Mesafe hesabı: Küresel yüzey mesafesi (metre cinsinden)
          ST_DistanceSphere(
            ST_ClosestPoint(
              r.path_geometry,
              (SELECT geom FROM user_point)
            ),
            (SELECT geom FROM user_point)
          ) AS distance_meters,

          -- Kullanıcı noktasının rota üzerindeki yüzde konumu (0.0-1.0)
          ST_LineLocatePoint(
            r.path_geometry,
            (SELECT geom FROM user_point)
          ) AS route_fraction

        FROM routes r
        WHERE
          r.is_active = true           -- Sadece aktif rotalar
          AND r.path_geometry IS NOT NULL  -- Geometry verisi olan rotalar
      )

      -- 3. Sonuçları mesafeye göre sırala ve en yakın 3 rotayı getir
      SELECT
        rd.id                                          AS route_id,
        rd.name                                        AS route_name,
        rd.direction,
        rd.description,
        rd.geojson_path,
        ROUND(rd.distance_meters::numeric, 2)          AS distance_meters,

        -- En yakın noktanın koordinatları
        ST_Y(rd.closest_point_geom)                    AS closest_point_lat,
        ST_X(rd.closest_point_geom)                    AS closest_point_lng,

        -- En yakın noktayı GeoJSON olarak
        ST_AsGeoJSON(rd.closest_point_geom)::json      AS closest_point_geojson,

        -- Rota üzerindeki yüzde konum (% kaçında?)
        ROUND((rd.route_fraction * 100)::numeric, 1)   AS route_progress_percent,

        -- Bu rota için sefer bilgileri
        (
          SELECT json_agg(
            json_build_object(
              'id',                 s.id,
              'start_time',         s.start_time,
              'end_time',           s.end_time,
              'frequency_minutes',  s.frequency_minutes,
              'day_type',           s.day_type
            )
            ORDER BY s.start_time
          )
          FROM schedules s
          WHERE s.route_id = rd.id AND s.is_active = true
        ) AS schedules,

        -- Bu rota için duraklar
        (
          SELECT json_agg(
            json_build_object(
              'name',       rs.stop_name,
              'order',      rs.stop_order,
              'latitude',   rs.latitude,
              'longitude',  rs.longitude,
              -- Her durağa olan mesafe
              'distance_to_stop_meters', ROUND(
                ST_DistanceSphere(
                  rs.geom,
                  (SELECT geom FROM user_point)
                )::numeric, 2
              )
            )
            ORDER BY rs.stop_order
          )
          FROM route_stops rs
          WHERE rs.route_id = rd.id
        ) AS stops

      FROM route_distances rd
      ORDER BY rd.distance_meters ASC
      LIMIT 3
    `;

    // Parametreler: $1=longitude, $2=latitude (PostGIS MakePoint sırası!)
    const result = await client.query(query, [longitude, latitude]);

    // ──────────────────────────────────────────────────────
    // SONUÇ İŞLEME: 500m mantığı
    // ──────────────────────────────────────────────────────
    return processRouteSearchResult(result.rows, latitude, longitude);

  } finally {
    client.release(); // Connection pool'a geri bırak
  }
}

// ============================================================
// SONUÇ İŞLEME FONKSİYONU
// ============================================================

/**
 * Ham sorgu sonuçlarını işler ve 500m kuralını uygular.
 *
 * @param {Array} rows     - Ham PostgreSQL sorgu sonuçları
 * @param {number} lat     - Kullanıcı enlemi
 * @param {number} lng     - Kullanıcı boylamı
 * @returns {RouteSearchResult}
 */
function processRouteSearchResult(rows, lat, lng) {
  // Hiç rota yok (veritabanı boş veya geometry yok)
  if (rows.length === 0) {
    return {
      success: false,
      found: false,
      message: 'Sistemde aktif dolmuş rotası bulunamadı.',
      user_location: { latitude: lat, longitude: lng },
      nearest_route: null,
      alternatives: [],
    };
  }

  const nearestRoute = rows[0];
  const distance = parseFloat(nearestRoute.distance_meters);

  // ──────────────────────────────────────────────────────
  // 500m KONTROL MANTIĞI
  // ──────────────────────────────────────────────────────
  if (distance > MAX_DISTANCE_METERS) {
    // Kullanıcı tüm rotalardan 500m'den uzakta
    return {
      success: false,
      found: false,
      message: `Rota Bulunamadı — en yakın dolmuş rotası ${formatDistance(distance)} uzakta.`,
      detail: `${MAX_DISTANCE_METERS}m yarıçapında aktif dolmuş rotası yok. ` +
              `En yakın rota "${nearestRoute.route_name}" rotasıdır.`,
      user_location: { latitude: lat, longitude: lng },
      nearest_route: formatRouteResult(nearestRoute),
      alternatives: rows.slice(1).map(formatRouteResult),
      max_distance_meters: MAX_DISTANCE_METERS,
    };
  }

  // Başarılı — rota bulundu, hangi alternatifler de mevcut?
  return {
    success: true,
    found: true,
    message: `En yakın dolmuş rotası bulundu: "${nearestRoute.route_name}"`,
    user_location: { latitude: lat, longitude: lng },
    nearest_route: formatRouteResult(nearestRoute),
    alternatives: rows.slice(1)
      .filter(r => parseFloat(r.distance_meters) <= MAX_DISTANCE_METERS)
      .map(formatRouteResult),
    max_distance_meters: MAX_DISTANCE_METERS,
  };
}

// ============================================================
// YARDIMCI FONKSİYONLAR
// ============================================================

/**
 * Ham rota satırını temiz bir formata dönüştürür.
 */
function formatRouteResult(row) {
  return {
    id: row.route_id,
    name: row.route_name,
    direction: row.direction,
    description: row.description,
    distance_meters: parseFloat(row.distance_meters),
    distance_label: formatDistance(parseFloat(row.distance_meters)),
    route_progress_percent: parseFloat(row.route_progress_percent),
    closest_point: {
      latitude: parseFloat(row.closest_point_lat),
      longitude: parseFloat(row.closest_point_lng),
      geojson: row.closest_point_geojson,
    },
    path: row.geojson_path,
    schedules: row.schedules || [],
    stops: row.stops || [],
  };
}

/**
 * Mesafeyi okunabilir formata çevirir.
 * @param {number} meters
 */
function formatDistance(meters) {
  if (meters < 1000) {
    return `${Math.round(meters)} metre`;
  }
  return `${(meters / 1000).toFixed(2)} km`;
}

/**
 * Koordinat doğrulama
 */
function validateCoordinates(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    throw new TypeError('Koordinatlar sayısal değer olmalıdır.');
  }
  if (lat < -90 || lat > 90) {
    throw new RangeError(`Geçersiz enlem: ${lat}. Enlem -90 ile 90 arasında olmalıdır.`);
  }
  if (lng < -180 || lng > 180) {
    throw new RangeError(`Geçersiz boylam: ${lng}. Boylam -180 ile 180 arasında olmalıdır.`);
  }

  // Ankara sınır kontrolü (opsiyonel uyarı)
  const ANKARA_BOUNDS = {
    lat: { min: 39.7, max: 40.2 },
    lng: { min: 32.4, max: 33.2 },
  };
  if (
    lat < ANKARA_BOUNDS.lat.min || lat > ANKARA_BOUNDS.lat.max ||
    lng < ANKARA_BOUNDS.lng.min || lng > ANKARA_BOUNDS.lng.max
  ) {
    console.warn(
      `⚠️  Uyarı: Koordinatlar (${lat}, ${lng}) Ankara sınırları dışında görünüyor.`
    );
  }
}

/**
 * Belirli bir rota ID'si için sefer saatlerini hesaplar.
 * Şu anki saate göre bir sonraki dolmuşun ne zaman geleceğini söyler.
 *
 * @param {number} routeId
 * @param {string} dayType - 'weekday' | 'saturday' | 'sunday'
 * @returns {Promise<NextDepartureInfo>}
 */
export async function getNextDeparture(routeId, dayType = 'weekday') {
  const client = await pool.connect();

  try {
    const now = new Date();
    const currentTime = now.toTimeString().slice(0, 5); // "HH:MM"

    const query = `
      SELECT
        s.id,
        s.start_time,
        s.end_time,
        s.frequency_minutes,
        s.day_type,
        -- Şu anki saate göre bir sonraki sefer (modüler aritmetik)
        TO_CHAR(
          (
            TO_TIMESTAMP(s.start_time, 'HH24:MI') +
            (
              CEIL(
                EXTRACT(EPOCH FROM (
                  TO_TIMESTAMP($2, 'HH24:MI') - TO_TIMESTAMP(s.start_time, 'HH24:MI')
                )) / (s.frequency_minutes * 60)
              ) * s.frequency_minutes * INTERVAL '1 minute'
            )
          )::time,
          'HH24:MI'
        ) AS next_departure_time,
        -- Kaç dakika kaldı?
        CEIL(
          EXTRACT(EPOCH FROM (
            TO_TIMESTAMP(s.start_time, 'HH24:MI') +
            (
              CEIL(
                EXTRACT(EPOCH FROM (
                  TO_TIMESTAMP($2, 'HH24:MI') - TO_TIMESTAMP(s.start_time, 'HH24:MI')
                )) / (s.frequency_minutes * 60)
              ) * s.frequency_minutes * INTERVAL '1 minute'
            ) - TO_TIMESTAMP($2, 'HH24:MI')
          )) / 60
        ) AS minutes_until_next
      FROM schedules s
      WHERE
        s.route_id = $1
        AND s.day_type = $3
        AND s.is_active = true
        AND $2 BETWEEN s.start_time AND s.end_time
      LIMIT 1
    `;

    const result = await client.query(query, [routeId, currentTime, dayType]);

    if (result.rows.length === 0) {
      return {
        available: false,
        message: 'Bu saatte sefer bulunmuyor.',
        current_time: currentTime,
      };
    }

    const row = result.rows[0];
    return {
      available: true,
      current_time: currentTime,
      next_departure: row.next_departure_time,
      minutes_until_next: Math.max(0, parseInt(row.minutes_until_next)),
      frequency_minutes: row.frequency_minutes,
      service_hours: `${row.start_time} - ${row.end_time}`,
    };

  } finally {
    client.release();
  }
}

// Pool'u dışarıya aç (graceful shutdown için)
export { pool };
