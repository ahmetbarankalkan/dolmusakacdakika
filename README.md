# 🚌 Ankara Dolmuş Tahmin Uygulaması

**Node.js + PostgreSQL (PostGIS) tabanlı konuma dayalı dolmuş rota arama sistemi.**

---

## 📐 Proje Mimarisi

```
dolmuşa kaç dakika/
├── prisma/
│   ├── schema.prisma                    # ORM şema tanımı
│   └── migrations/
│       └── 001_add_postgis_geometry.sql # PostGIS eklenti & geometry sütunları
├── src/
│   ├── index.js                         # Express sunucu
│   ├── routes/
│   │   └── routeRouter.js               # API endpoint'leri
│   ├── services/
│   │   └── routeSearchService.js        # ⭐ PostGIS arama motoru
│   ├── db/
│   │   ├── setup-postgis.js             # PostGIS kurulum scripti
│   │   └── seed.js                      # Örnek veri yükleme
│   └── tests/
│       └── query-demo.js                # Test senaryoları
├── .env.example
├── package.json
└── README.md
```

---

## 🗄️ Veritabanı Şeması

### `routes` Tablosu
| Sütun | Tip | Açıklama |
|-------|-----|----------|
| `id` | INT (PK) | Otomatik artan birincil anahtar |
| `name` | VARCHAR(100) | Rota adı (örn: "Kızılay - Çankaya") |
| `direction` | VARCHAR(50) | `gidis` veya `donus` |
| `geojson_path` | JSON | Ham GeoJSON LineString |
| `path_geometry` | geometry(LineString, 4326) | **PostGIS geometry** (spatial index var) |
| `description` | TEXT | Rota açıklaması |
| `is_active` | BOOLEAN | Aktif/pasif durumu |

### `schedules` Tablosu
| Sütun | Tip | Açıklama |
|-------|-----|----------|
| `id` | INT (PK) | Birincil anahtar |
| `route_id` | INT (FK) | Hangi rotaya ait |
| `start_time` | VARCHAR(5) | Servis başlangıcı `"06:00"` |
| `end_time` | VARCHAR(5) | Servis bitişi `"23:00"` |
| `frequency_minutes` | INT | Kaç dakikada bir sefer |
| `day_type` | VARCHAR(20) | `weekday`, `saturday`, `sunday` |

### `route_stops` Tablosu (Bonus)
| Sütun | Tip | Açıklama |
|-------|-----|----------|
| `id` | INT (PK) | Birincil anahtar |
| `route_id` | INT (FK) | Hangi rotaya ait |
| `stop_name` | VARCHAR(100) | Durak adı |
| `stop_order` | INT | Durak sırası |
| `latitude` / `longitude` | FLOAT | Koordinatlar |
| `geom` | geometry(Point, 4326) | PostGIS nokta geometrisi |

---

## 🗺️ PostGIS Sorgu Açıklaması

Ana sorgu `src/services/routeSearchService.js` içindedir. Kullanılan fonksiyonlar:

```sql
WITH user_point AS (
  -- Kullanıcı koordinatını PostGIS geometry'e dönüştür
  SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326) AS geom
  --                         ^^^  ^^^
  --                      longitude latitude  ← Sıra önemli!
),

route_distances AS (
  SELECT
    r.id,
    r.name,

    -- ST_ClosestPoint: LineString üzerindeki en yakın nokta
    ST_ClosestPoint(r.path_geometry, (SELECT geom FROM user_point))
      AS closest_point_geom,

    -- ST_DistanceSphere: Küresel yüzey mesafesi (metre)
    ST_DistanceSphere(
      ST_ClosestPoint(r.path_geometry, (SELECT geom FROM user_point)),
      (SELECT geom FROM user_point)
    ) AS distance_meters,

    -- ST_LineLocatePoint: Rota üzerindeki % konum (0.0-1.0)
    ST_LineLocatePoint(r.path_geometry, (SELECT geom FROM user_point))
      AS route_fraction

  FROM routes r
  WHERE r.is_active = true AND r.path_geometry IS NOT NULL
)

SELECT * FROM route_distances ORDER BY distance_meters ASC LIMIT 3;
```

### Fonksiyon Açıklamaları

| Fonksiyon | Açıklama |
|-----------|----------|
| `ST_MakePoint(lng, lat)` | Koordinatlardan Point geometrisi oluşturur |
| `ST_SetSRID(..., 4326)` | WGS84 koordinat sistemine atar |
| `ST_ClosestPoint(line, point)` | LineString'e en yakın noktayı bulur |
| `ST_DistanceSphere(p1, p2)` | İki nokta arası küresel mesafe (metre) |
| `ST_LineLocatePoint(line, pt)` | Noktanın rota üzerindeki konumu (0.0–1.0) |
| `ST_AsGeoJSON(geom)` | Geometry'i GeoJSON'a çevirir |

### 500m Mantığı

```javascript
const MAX_DISTANCE_METERS = 500;

if (distance > MAX_DISTANCE_METERS) {
  return {
    success: false,
    found: false,
    message: `Rota Bulunamadı — en yakın dolmuş rotası ${distance} metre uzakta.`
  };
}
```

---

## 🚀 Kurulum

### Ön Gereksinimler
- Node.js 18+
- PostgreSQL 14+ **ve PostGIS eklentisi**
- (Windows) [PostGIS installer](https://postgis.net/windows_downloads/) veya Docker

### 1. PostgreSQL + PostGIS Kurulumu (Docker ile - önerilen)

```bash
docker run --name ankara-dolmus-db \
  -e POSTGRES_PASSWORD=sifreniz \
  -e POSTGRES_DB=ankara_dolmus \
  -p 5432:5432 \
  -d postgis/postgis:16-3.4
```

### 2. Bağımlılıkları Kur

```bash
npm install
```

### 3. Ortam Değişkenlerini Ayarla

```bash
copy .env.example .env
# .env dosyasını düzenle:
# DATABASE_URL="postgresql://postgres:sifreniz@localhost:5432/ankara_dolmus"
```

### 4. Prisma Migration

```bash
npm run db:generate   # Prisma client oluştur
npm run db:push       # Şemayı veritabanına uygula
```

### 5. PostGIS Kurulumu

```bash
npm run db:setup-postgis   # Geometry sütunları ve indexler
```

### 6. Örnek Veri Yükle

```bash
npm run db:seed   # Ankara dolmuş rotalarını yükle
```

### 7. Sunucuyu Başlat

```bash
npm run dev   # Geliştirme modu (watch)
npm start     # Üretim modu
```

---

## 📡 API Kullanımı

### Konuma Göre Rota Ara (POST)

```bash
curl -X POST http://localhost:3000/api/routes/search \
  -H "Content-Type: application/json" \
  -d '{"latitude": 39.9334, "longitude": 32.8597}'
```

### Konuma Göre Rota Ara (GET)

```bash
curl "http://localhost:3000/api/routes/search?lat=39.9334&lng=32.8597"
```

### Başarılı Yanıt (200)

```json
{
  "success": true,
  "found": true,
  "message": "En yakın dolmuş rotası bulundu: \"Kızılay - Çankaya (Tunalı)\"",
  "user_location": { "latitude": 39.9334, "longitude": 32.8597 },
  "nearest_route": {
    "id": 1,
    "name": "Kızılay - Çankaya (Tunalı)",
    "direction": "gidis",
    "distance_meters": 12.5,
    "distance_label": "13 metre",
    "route_progress_percent": 0.0,
    "closest_point": {
      "latitude": 39.9334,
      "longitude": 32.8597
    },
    "schedules": [
      { "start_time": "06:00", "end_time": "23:00", "frequency_minutes": 10 }
    ]
  },
  "alternatives": [...]
}
```

### Rota Bulunamadı Yanıtı (404)

```json
{
  "success": false,
  "found": false,
  "message": "Rota Bulunamadı — en yakın dolmuş rotası 2340 metre uzakta.",
  "detail": "500m yarıçapında aktif dolmuş rotası yok. En yakın rota \"Ulus - Batıkent\" rotasıdır.",
  "nearest_route": {
    "name": "Ulus - Batıkent",
    "distance_meters": 2340.5,
    "distance_label": "2.34 km"
  }
}
```

### Bir Sonraki Sefer

```bash
curl "http://localhost:3000/api/routes/1/next-departure?day_type=weekday"
```

---

## 🧪 Test Çalıştır

```bash
node src/tests/query-demo.js
```

---

## ⚡ Performans İpuçları

1. **GIST Index** — `path_geometry` üzerinde spatial index var, büyük veri setlerinde kritik
2. **CTE ile yeniden kullanım** — `user_point` CTE tek hesaplanır, tüm subsorguların tekrar hesaplamaması sağlanır
3. **Connection Pool** — `pg.Pool` max 10 bağlantı ile yönetilir
4. **LIMIT 3** — Sadece en yakın 3 rota döner, performansı korur
