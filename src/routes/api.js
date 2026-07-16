/**
 * src/routes/api.js
 * ─────────────────────────────────────────────────────────────
 * Tüm REST API endpoint'leri
 *
 *  GET  /api/nearby-routes   — PostGIS 500m kuralı + ETA
 *  GET  /api/routes          — Tüm aktif rotaları listele
 *  GET  /api/routes/:id      — Tekil rota detayı
 *  GET  /api/health          — Sağlık kontrolü
 * ─────────────────────────────────────────────────────────────
 */
import { Router }                      from 'express';
import pool                            from '../lib/db.js';
import prisma                          from '../lib/prisma.js';
import { computeETA, getActiveSchedule } from '../services/eta.js';

const router = Router();

// ── Sabitler ─────────────────────────────────────────────────────────────────
const MAX_DISTANCE_M = 500; // 500 metre kuralı

// ═══════════════════════════════════════════════════════════════════════════════
// GET /api/nearby-routes?lat=39.9334&lng=32.8597
// ─────────────────────────────────────────────────────────────────────────────
// PostGIS ile kullanıcıya en yakın dolmuş rotalarını bulur.
// 500m kuralını uygular; ETA hesaplar.
// ═══════════════════════════════════════════════════════════════════════════════
router.get(['/nearby-routes', '/routes/search'], async (req, res) => {
  // ── Giriş doğrulama ───────────────────────────────────────────────────────
  const lat = parseFloat(req.query.lat ?? req.query.latitude);
  const lng = parseFloat(req.query.lng ?? req.query.longitude);

  if (isNaN(lat) || isNaN(lng)) {
    return res.status(400).json({
      success: false,
      error:   'Geçersiz koordinat',
      message: 'lat ve lng query parametreleri sayısal değer olmalıdır.',
      example: '/api/nearby-routes?lat=39.9334&lng=32.8597',
    });
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({
      success: false,
      error:   'Koordinat aralık hatası',
      message: 'Geçerli enlem: -90..90, boylam: -180..180',
    });
  }

  const client = await pool.connect();

  try {
    /*
     * ── PostGIS Sorgusu ────────────────────────────────────────────────────
     *
     * CTE yapısı:
     *  user_point   → Kullanıcı koordinatı (WGS84 Point, SRID 4326)
     *  route_dist   → Her rota için:
     *                   • ST_ClosestPoint  : LineString üzerindeki en yakın nokta
     *                   • ST_DistanceSphere: Küresel yüzey mesafesi (metre)
     *                   • ST_Length        : Rota toplam uzunluğu (metre)
     *                   • ST_LineLocatePoint: Rota üzerindeki yüzde konum
     *
     *  Filtre: yalnızca is_active=true ve path_geometry dolu rotalar
     *  Sıralama: mesafeye göre ASC, limit 5
     */
    const { rows } = await client.query(
      `
      WITH user_point AS (
        SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326) AS geom
        --                          ^^^  ^^^
        --                       longitude latitude
      ),
      route_dist AS (
        SELECT
          r.id,
          r.name,
          r.direction,
          r.description,
          r.geojson_path,

          -- En yakın nokta koordinatı
          ST_Y( ST_ClosestPoint(r.path_geometry, up.geom) )  AS closest_lat,
          ST_X( ST_ClosestPoint(r.path_geometry, up.geom) )  AS closest_lng,

          -- Kullanıcı ile rota arasındaki en kısa mesafe (metre)
          ST_DistanceSphere(
            ST_ClosestPoint(r.path_geometry, up.geom),
            up.geom
          ) AS distance_m,

          -- Rota toplam uzunluğu (metre) — ETA hesabı için
          ST_Length(r.path_geometry::geography) AS route_length_m,

          -- Rota üzerindeki konum yüzdesi (0.0 = başlangıç, 1.0 = son)
          ROUND(
            (ST_LineLocatePoint(r.path_geometry, up.geom) * 100)::numeric, 1
          ) AS route_progress_pct

        FROM routes r, user_point up
        WHERE
          r.is_active        = true
          AND r.path_geometry IS NOT NULL
      )
      SELECT *
      FROM route_dist
      ORDER BY distance_m ASC
      LIMIT 5
      `,
      [lng, lat] // $1=longitude, $2=latitude (MakePoint sırası!)
    );

    // ── Hiç rota yok ──────────────────────────────────────────────────────────
    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        found:   false,
        message: 'Sistemde aktif dolmuş rotası bulunamadı.',
        user_location: { latitude: lat, longitude: lng },
      });
    }

    const nearest     = rows[0];
    const distanceM   = parseFloat(nearest.distance_m);
    const isInRange   = distanceM <= MAX_DISTANCE_M;

    // ── 500m kuralı dışındaysa ────────────────────────────────────────────────
    if (!isInRange) {
      return res.status(404).json({
        success:        false,
        found:          false,
        message:        `Rota Bulunamadı — en yakın dolmuş rotası ${formatDistance(distanceM)} uzakta.`,
        detail:         `${MAX_DISTANCE_M}m yarıçapında aktif dolmuş rotası yok.`,
        user_location:  { latitude: lat, longitude: lng },
        nearest_route:  buildRouteInfo(nearest, null),
        max_distance_m: MAX_DISTANCE_M,
      });
    }

    // ── Başarılı: rota(lar) bulundu ───────────────────────────────────────────
    // Sefer programlarını getir
    const routeIds = rows
      .filter(r => parseFloat(r.distance_m) <= MAX_DISTANCE_M)
      .map(r => r.id);

    const schedulesMap = await fetchSchedulesMap(routeIds);

    // Her rota için ETA hesapla
    const routesWithETA = rows
      .filter(r => parseFloat(r.distance_m) <= MAX_DISTANCE_M)
      .map(r => {
        const schedules = schedulesMap[r.id] ?? [];
        const active    = getActiveSchedule(schedules);
        const eta       = computeETA({
          distanceToRouteM: parseFloat(r.distance_m),
          routeLengthM:     parseFloat(r.route_length_m),
          frequencyMin:     active?.frequency_minutes ?? null,
          exactDeps:        active?.exact_departures  ?? null,
          startTime:        active?.start_time        ?? '06:00',
          endTime:          active?.end_time          ?? '23:00',
        });
        return buildRouteInfo(r, eta, schedules);
      });

    return res.status(200).json({
      success:       true,
      found:         true,
      message:       `${routesWithETA.length} dolmuş rotası bulundu.`,
      user_location: { latitude: lat, longitude: lng },
      routes:        routesWithETA,
      max_distance_m: MAX_DISTANCE_M,
      query_time:    new Date().toISOString(),
    });

  } catch (err) {
    console.error('❌ /nearby-routes hatası:', err);
    return res.status(500).json({
      success: false,
      error:   'Sunucu hatası',
      message: err.message,
    });
  } finally {
    client.release();
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// GET /api/routes — Tüm aktif rotaları listele
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/routes', async (req, res) => {
  try {
    const routes = await prisma.route.findMany({
      where:   { is_active: true },
      include: {
        schedules: { where: { is_active: true }, orderBy: { start_time: 'asc' } },
        stops:     { orderBy: { stop_order: 'asc' } },
      },
      orderBy: { id: 'asc' },
    });

    return res.json({ success: true, count: routes.length, routes });
  } catch (err) {
    console.error('❌ /routes hatası:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// GET /api/routes/:id — Tekil rota detayı
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/routes/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);

  if (isNaN(id)) {
    return res.status(400).json({ success: false, error: 'Geçersiz rota ID' });
  }

  try {
    const route = await prisma.route.findUnique({
      where:   { id },
      include: {
        schedules: { where: { is_active: true }, orderBy: { start_time: 'asc' } },
        stops:     { orderBy: { stop_order: 'asc' } },
      },
    });

    if (!route) {
      return res.status(404).json({ success: false, error: 'Rota bulunamadı' });
    }

    return res.json({ success: true, route });
  } catch (err) {
    console.error('❌ /routes/:id hatası:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// GET /api/health — Sağlık & PostGIS versiyonu
// ═══════════════════════════════════════════════════════════════════════════════
router.get('/health', async (req, res) => {
  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      `SELECT
         PostGIS_Version()                         AS postgis_version,
         version()                                 AS pg_version,
         (SELECT COUNT(*) FROM routes)             AS route_count,
         (SELECT COUNT(*) FROM routes
          WHERE path_geometry IS NOT NULL)         AS routes_with_geometry,
         NOW()                                     AS db_time`
    );
    return res.json({ status: 'ok', ...rows[0] });
  } catch (err) {
    return res.status(503).json({ status: 'error', message: err.message });
  } finally {
    client.release();
  }
});

// ─── Yardımcı Fonksiyonlar ────────────────────────────────────────────────────

/** Sefer programlarını route_id → schedules[] map'ine çevirir */
async function fetchSchedulesMap(routeIds) {
  const schedules = await prisma.schedule.findMany({
    where: { route_id: { in: routeIds }, is_active: true },
    orderBy: { start_time: 'asc' },
  });

  return schedules.reduce((acc, s) => {
    acc[s.route_id] = acc[s.route_id] ?? [];
    acc[s.route_id].push(s);
    return acc;
  }, {});
}

/** Ham DB satırını temiz API nesnesine çevirir */
function buildRouteInfo(row, eta, schedules = []) {
  const distM = parseFloat(row.distance_m ?? 0);
  return {
    id:          row.id,
    name:        row.name,
    direction:   row.direction,
    description: row.description ?? null,
    path:        row.geojson_path ?? null,

    distance: {
      meters: Math.round(distM),
      label:  formatDistance(distM),
    },

    closest_point: {
      latitude:  parseFloat(row.closest_lat ?? 0),
      longitude: parseFloat(row.closest_lng ?? 0),
    },

    route_progress_pct: parseFloat(row.route_progress_pct ?? 0),
    route_length_m:     Math.round(parseFloat(row.route_length_m ?? 0)),

    eta: eta ?? null,

    schedules: schedules.map(s => ({
      id:               s.id,
      start_time:       s.start_time,
      end_time:         s.end_time,
      frequency_minutes: s.frequency_minutes,
      day_type:         s.day_type,
    })),
  };
}

/** Metreyi okunabilir stringe çevirir */
function formatDistance(meters) {
  return meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toFixed(2)} km`;
}

export default router;
