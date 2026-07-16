-- ============================================================
-- PostGIS Kurulum & Trigger Migration
-- Prisma db push sonrası çalıştırın:
--   node prisma/run-migration.js
-- ============================================================

-- 1. PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- ============================================================
-- 2. routes tablosuna path_geometry sütunu ekle
-- ============================================================
ALTER TABLE routes
  ADD COLUMN IF NOT EXISTS path_geometry geometry(LineString, 4326);

-- Spatial index
CREATE INDEX IF NOT EXISTS idx_routes_path_geometry
  ON routes USING GIST(path_geometry);

-- ============================================================
-- 3. route_stops tablosuna geom sütunu ekle
-- ============================================================
ALTER TABLE route_stops
  ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);

-- Spatial index
CREATE INDEX IF NOT EXISTS idx_route_stops_geom
  ON route_stops USING GIST(geom);

-- ============================================================
-- 4. TRİGGER: route_stops INSERT/UPDATE → geom otomatik doldur
-- ============================================================
CREATE OR REPLACE FUNCTION fn_sync_stop_geom()
RETURNS TRIGGER AS $$
BEGIN
  NEW.geom := ST_SetSRID(
    ST_MakePoint(NEW.longitude, NEW.latitude),
    4326
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_stop_geom ON route_stops;
CREATE TRIGGER trg_sync_stop_geom
  BEFORE INSERT OR UPDATE OF latitude, longitude
  ON route_stops
  FOR EACH ROW
  EXECUTE FUNCTION fn_sync_stop_geom();

-- ============================================================
-- 5. TRİGGER: routes INSERT/UPDATE → path_geometry otomatik doldur
-- ============================================================
CREATE OR REPLACE FUNCTION fn_sync_route_geometry()
RETURNS TRIGGER AS $$
BEGIN
  -- Sadece geojson_path doluysa geometry güncelle
  IF NEW.geojson_path IS NOT NULL THEN
    BEGIN
      NEW.path_geometry := ST_GeomFromGeoJSON(NEW.geojson_path::text);
    EXCEPTION WHEN OTHERS THEN
      -- Geçersiz GeoJSON varsa path_geometry'yi NULL bırak, hata fırlatma
      NEW.path_geometry := NULL;
    END;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_route_geometry ON routes;
CREATE TRIGGER trg_sync_route_geometry
  BEFORE INSERT OR UPDATE OF geojson_path
  ON routes
  FOR EACH ROW
  EXECUTE FUNCTION fn_sync_route_geometry();

-- ============================================================
-- 6. Mevcut verileri güncelle (trigger öncesi girilen kayıtlar)
-- ============================================================
UPDATE route_stops
SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
WHERE geom IS NULL;

UPDATE routes
SET path_geometry = ST_GeomFromGeoJSON(geojson_path::text)
WHERE geojson_path IS NOT NULL AND path_geometry IS NULL;

-- ============================================================
-- 7. Doğrulama
-- ============================================================
DO $$
DECLARE
  v_routes_ok   INT;
  v_stops_ok    INT;
  v_trigger_rt  TEXT;
  v_trigger_st  TEXT;
BEGIN
  SELECT COUNT(*) INTO v_routes_ok
    FROM routes WHERE path_geometry IS NOT NULL;
  SELECT COUNT(*) INTO v_stops_ok
    FROM route_stops WHERE geom IS NOT NULL;
  SELECT tgname INTO v_trigger_rt
    FROM pg_trigger WHERE tgname = 'trg_sync_route_geometry';
  SELECT tgname INTO v_trigger_st
    FROM pg_trigger WHERE tgname = 'trg_sync_stop_geom';

  RAISE NOTICE '✅ Migration OK | routes_with_geom=% | stops_with_geom=% | route_trigger=% | stop_trigger=%',
    v_routes_ok, v_stops_ok,
    COALESCE(v_trigger_rt, 'MISSING'),
    COALESCE(v_trigger_st, 'MISSING');
END $$;
