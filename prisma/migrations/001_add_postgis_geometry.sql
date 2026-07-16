-- ============================================================
-- PostGIS Migration: routes ve route_stops tablolarına coğrafi sütunları ekle
-- ============================================================

-- PostGIS eklentisini etkinleştir (süper kullanıcı gerektirebilir)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;

-- 1. routes tablosuna PostGIS geometry sütunu ekle
-- SRID 4326 = WGS84 (GPS koordinatları için standart)
ALTER TABLE routes
  ADD COLUMN IF NOT EXISTS path_geometry geometry(LineString, 4326);

-- Spatial index oluştur (hızlı konuma dayalı sorgular için kritik)
CREATE INDEX IF NOT EXISTS idx_routes_path_geometry
  ON routes USING GIST(path_geometry);

-- 2. route_stops tablosuna PostGIS nokta sütunu ekle
ALTER TABLE route_stops
  ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);

-- Spatial index oluştur
CREATE INDEX IF NOT EXISTS idx_route_stops_geom
  ON route_stops USING GIST(geom);


-- ============================================================
-- AUTOMATIC GEOMETRY TRIGGERS (Otomatik Hesaplama Tetikleyicileri)
-- ============================================================

-- A. route_stops tablosunda lat/lng girildiğinde geom alanını otomatik doldur
CREATE OR REPLACE FUNCTION update_route_stops_geom()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326);
  ELSE
    NEW.geom := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_route_stops_geom ON route_stops;
CREATE TRIGGER trg_update_route_stops_geom
BEFORE INSERT OR UPDATE ON route_stops
FOR EACH ROW
EXECUTE FUNCTION update_route_stops_geom();


-- B. routes tablosunda geojson_path girildiğinde path_geometry alanını otomatik doldur
CREATE OR REPLACE FUNCTION update_routes_geometry()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.geojson_path IS NOT NULL THEN
    NEW.path_geometry := ST_GeomFromGeoJSON(NEW.geojson_path::text);
  ELSE
    NEW.path_geometry := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_routes_geometry ON routes;
CREATE TRIGGER trg_update_routes_geometry
BEFORE INSERT OR UPDATE ON routes
FOR EACH ROW
EXECUTE FUNCTION update_routes_geometry();


-- ============================================================
-- MEVCUT VERİLERİ GEÇMİŞE DÖNÜK GÜNCELLEME (Migration Sonrası İlk Çalışma İçin)
-- ============================================================

-- Mevcut route_stops koordinatlarını tetikleyiciyi manuel tetikleyerek doldur
UPDATE route_stops
SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
WHERE geom IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL;

-- Mevcut routes GeoJSON'larını geometry formatına çevir
UPDATE routes
SET path_geometry = ST_GeomFromGeoJSON(geojson_path::text)
WHERE path_geometry IS NULL AND geojson_path IS NOT NULL;


-- ============================================================
-- ÖRNEK ROTA VERİLERİ (Ankara Test Hatları)
-- ============================================================

-- Benzersizlik kısıtlaması ekleme (ON CONFLICT'in düzgün çalışması için)
ALTER TABLE routes 
  DROP CONSTRAINT IF EXISTS unique_route_name_direction;

ALTER TABLE routes 
  ADD CONSTRAINT unique_route_name_direction UNIQUE (name, direction);

-- Verileri ekle (Tekrar çalıştırıldığında çakışmayı önler)
INSERT INTO routes (name, direction, description, is_active, geojson_path)
VALUES 
  ('Kızılay - Çankaya', 'gidis', 'Kızılay''dan Çankaya''ya gidiş hattı', true, 
   '{"type":"LineString","coordinates":[[32.8597,39.9334],[32.8612,39.9289],[32.8634,39.9231],[32.8658,39.9189]]}'::json),
  ('Çankaya - Kızılay', 'donus', 'Çankaya''dan Kızılay''a dönüş hattı', true,
   '{"type":"LineString","coordinates":[[32.8658,39.9189],[32.8634,39.9231],[32.8612,39.9289],[32.8597,39.9334]]}'::json),
  ('Ulus - Batıkent', 'gidis', 'Ulus''tan Batıkent''e gidiş hattı', true,
   '{"type":"LineString","coordinates":[[32.8541,39.9425],[32.8498,39.9467],[32.8423,39.9521],[32.8312,39.9578]]}'::json)
ON CONFLICT (name, direction) DO NOTHING;


-- ============================================================
-- DOĞRULAMA VE CBS TEST SORGUSU
-- ============================================================
SELECT 
  id, 
  name, 
  direction,
  ST_AsText(path_geometry) AS path_wkt,
  ST_Length(path_geometry::geography) AS length_meters
FROM routes
WHERE path_geometry IS NOT NULL;