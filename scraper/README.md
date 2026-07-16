# Ankara Dolmuş Rota Scraper

Ankara'daki iki dolmuş veri kaynağından otomatik rota çeken araç.

## Kaynaklar & Teknik Analiz

| Site | Veri Formatı | Yöntem |
|------|-------------|--------|
| [ankaradolmus.com](https://ankaradolmus.com) | HTML içinde `<script id="transit-routes-data">` JSON bloğu | `node-fetch` + `cheerio` (hızlı, puppeteer yok) |
| [dolmusla.com](https://www.dolmusla.com) | Nuxt SSR SPA, koordinatlar JS ile yükleniyor | `puppeteer` (headless Chromium) |

## Kurulum

```bash
cd scraper
npm install
```

> **Not**: `puppeteer` ilk yüklemede ~170MB Chromium indirir.

## Kullanım

### Adım 1: Scrape Et

```bash
npm run scrape
```

Çıktı: `scraper/ankara-dolmus-rotalari.json`

### Adım 2: Veritabanına Import Et

```bash
npm run import
```

Ana dizindeki `.env` içindeki `DATABASE_URL` kullanılır.

## Çıktı Formatı

```json
{
  "metadata": {
    "generated_at": "2026-07-16T10:00:00Z",
    "total_routes": 42,
    "sources": ["ankaradolmus.com", "dolmusla.com"],
    "format": "GeoJSON LineString (coordinates: [lng, lat])"
  },
  "routes": [
    {
      "name": "BALGAT, 100. YIL",
      "direction": "gidis",
      "source": "ankaradolmus.com",
      "color": "#ec4899",
      "route_code": "balgat-100-yil",
      "point_count": 245,
      "coordinates": [[32.798102, 39.893384], [32.798443, 39.893491], ...],
      "geojson": {
        "type": "Feature",
        "properties": { "name": "BALGAT, 100. YIL", ... },
        "geometry": { "type": "LineString", "coordinates": [...] }
      }
    }
  ]
}
```

## Teknik Detaylar

### ankaradolmus.com Stratejisi
Sayfa, tüm rota koordinatlarını HTML içinde gömülü JSON olarak sunar:
```html
<script id="transit-routes-data" type="application/json">
[{"id":118,"name":"BALGAT, 100. YIL","code":"balgat-100-yil",
  "color":"#ec4899","path":[{"lat":39.893384,"lng":32.798102},...]}]
</script>
```

### dolmusla.com Stratejisi
Nuxt SPA olduğu için 3 katmanlı yaklaşım:
1. **Network intercept**: Puppeteer ile API yanıtlarını yakala
2. **Leaflet nesnesi**: `window.L.Map` polyline'larını çıkar
3. **HTML regex fallback**: Sayfa HTML'sinde koordinat pattern'ı ara

### Yön Tespiti
- `ankaradolmus.com`: Aynı isimle 2 kayıt = gidiş / dönüş
- `dolmusla.com`: Tek kayıt = "belirsiz" (site tek yön veriyor)

## Notlar

- Scraper `1200-2000ms` bekleme süresiyle çalışır (rate limiting)
- Ankara bounding box filtresi: lat 39.5-40.3, lng 32.3-33.3
- Tekrar eden koordinatlar otomatik kaldırılır
