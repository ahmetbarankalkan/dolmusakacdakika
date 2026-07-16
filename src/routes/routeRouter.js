/**
 * Express.js Router - Rota Arama API Endpoint'leri
 */

import express from 'express';
import { findNearestRoute, getNextDeparture } from '../services/routeSearchService.js';
import { PrismaClient } from '@prisma/client';

const router = express.Router();
const prisma = new PrismaClient();

// ============================================================
// POST /api/routes/search
// Konuma göre en yakın dolmuş rotasını bul
// ============================================================
router.post('/search', async (req, res) => {
  try {
    const { latitude, longitude } = req.body;

    // Giriş doğrulama
    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Eksik parametre',
        message: 'latitude ve longitude değerleri gereklidir.',
        example: { latitude: 39.9334, longitude: 32.8597 },
      });
    }

    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);

    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({
        success: false,
        error: 'Geçersiz koordinat',
        message: 'latitude ve longitude sayısal değer olmalıdır.',
      });
    }

    // Ana arama servisini çağır
    const result = await findNearestRoute(lat, lng);

    // HTTP durum kodu: bulunduysa 200, bulunamadıysa 404
    const statusCode = result.found ? 200 : 404;

    return res.status(statusCode).json(result);

  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) {
      return res.status(400).json({
        success: false,
        error: 'Geçersiz giriş',
        message: error.message,
      });
    }

    console.error('Rota arama hatası:', error);
    return res.status(500).json({
      success: false,
      error: 'Sunucu hatası',
      message: 'Rota arama sırasında bir hata oluştu.',
    });
  }
});

// ============================================================
// GET /api/routes/search?lat=...&lng=...
// GET metodu ile de arama yapılabilsin (URL parametresi)
// ============================================================
router.get('/search', async (req, res) => {
  const { lat, lng, latitude, longitude } = req.query;
  const userLat = parseFloat(lat || latitude);
  const userLng = parseFloat(lng || longitude);

  if (isNaN(userLat) || isNaN(userLng)) {
    return res.status(400).json({
      success: false,
      error: 'Eksik veya geçersiz koordinat',
      message: 'lat ve lng (veya latitude ve longitude) query parametreleri gereklidir.',
      example_url: '/api/routes/search?lat=39.9334&lng=32.8597',
    });
  }

  try {
    const result = await findNearestRoute(userLat, userLng);
    return res.status(result.found ? 200 : 404).json(result);
  } catch (error) {
    console.error('Rota arama hatası:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================================
// GET /api/routes/:id/next-departure
// Bir rota için bir sonraki sefer saatini bul
// ============================================================
router.get('/:id/next-departure', async (req, res) => {
  try {
    const routeId = parseInt(req.params.id);
    const dayType = req.query.day_type || 'weekday';

    if (isNaN(routeId)) {
      return res.status(400).json({ success: false, error: 'Geçersiz rota ID' });
    }

    const departure = await getNextDeparture(routeId, dayType);
    return res.json({ success: true, route_id: routeId, ...departure });

  } catch (error) {
    console.error('Sefer saati hatası:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================================
// GET /api/routes
// Tüm aktif rotaları listele
// ============================================================
router.get('/', async (req, res) => {
  try {
    const routes = await prisma.route.findMany({
      where: { is_active: true },
      include: {
        schedules: { where: { is_active: true }, orderBy: { start_time: 'asc' } },
        stops: { orderBy: { stop_order: 'asc' } },
      },
      orderBy: { id: 'asc' },
    });

    return res.json({ success: true, count: routes.length, routes });
  } catch (error) {
    console.error('Rota listesi hatası:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================================
// GET /api/routes/:id
// Tekil rota detayı
// ============================================================
router.get('/:id', async (req, res) => {
  try {
    const routeId = parseInt(req.params.id);
    const route = await prisma.route.findUnique({
      where: { id: routeId },
      include: {
        schedules: { orderBy: { start_time: 'asc' } },
        stops: { orderBy: { stop_order: 'asc' } },
      },
    });

    if (!route) {
      return res.status(404).json({ success: false, error: 'Rota bulunamadı' });
    }

    return res.json({ success: true, route });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
