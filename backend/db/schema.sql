-- Qala AI — PostgreSQL + PostGIS schema
-- Layers: raw (as fetched) → core (clean, typed) → mart (views for analytics/API)
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE SCHEMA IF NOT EXISTS raw;
CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS mart;

-- ───────────── provenance
CREATE TABLE IF NOT EXISTS core.sources (
    id            text PRIMARY KEY,           -- 'open_meteo_air', 'stat_gov_kz', ...
    name          text NOT NULL,
    kind          text NOT NULL,              -- api | html | pdf | file | registry
    url           text NOT NULL,
    domain        text NOT NULL,              -- ecology | demography | geo | ...
    license       text,
    rows          integer DEFAULT 0,
    period        text,
    last_fetched  timestamptz,
    status        text DEFAULT 'ok',          -- ok | stale | error | offline_snapshot
    quality       real DEFAULT 1.0            -- share of valid values after cleaning
);

CREATE TABLE IF NOT EXISTS raw.payloads (
    id          bigserial PRIMARY KEY,
    source_id   text REFERENCES core.sources(id),
    fetched_at  timestamptz DEFAULT now(),
    url         text,
    payload     jsonb
);

CREATE TABLE IF NOT EXISTS core.pipeline_runs (
    id          bigserial PRIMARY KEY,
    source_id   text,
    started_at  timestamptz DEFAULT now(),
    finished_at timestamptz,
    rows        integer,
    status      text,
    log         text
);

-- ───────────── time series
-- hourly air quality in Oskemen (Open-Meteo/CAMS, OpenAQ, Kazhydromet)
CREATE TABLE IF NOT EXISTS core.air_hourly (
    ts        timestamptz NOT NULL,
    station   text NOT NULL DEFAULT 'oskemen_center',
    pm25      real, pm10 real, so2 real, no2 real, co real, o3 real,
    source_id text,
    PRIMARY KEY (ts, station)
);

-- hourly weather incl. 850 hPa temperature for inversion detection
CREATE TABLE IF NOT EXISTS core.weather_hourly (
    ts           timestamptz PRIMARY KEY,
    temp_2m      real,
    temp_850     real,
    wind_speed   real,      -- m/s at 10 m
    wind_dir     real,      -- degrees
    pressure     real,
    humidity     real,
    precip       real,
    inversion    boolean,   -- temp_850 > temp_2m (derived)
    source_id    text
);

-- daily river discharge (GloFAS via Open-Meteo Flood API)
CREATE TABLE IF NOT EXISTS core.river_daily (
    day        date NOT NULL,
    river      text NOT NULL,    -- 'irtysh' | 'ulba'
    discharge  real,             -- m3/s
    is_forecast boolean DEFAULT false,
    source_id  text,
    PRIMARY KEY (day, river)
);

-- generic indicator observations (regions, city, country)
CREATE TABLE IF NOT EXISTS core.indicators (
    code      text PRIMARY KEY,   -- 'population', 'net_migration', 'avg_salary', ...
    name_ru   text NOT NULL,
    unit      text,
    domain    text NOT NULL,
    higher_is_worse boolean DEFAULT false
);

CREATE TABLE IF NOT EXISTS core.observations (
    indicator   text REFERENCES core.indicators(code),
    geo_code    text NOT NULL,      -- 'KZ', region code ('KZ-VOS'), or 'oskemen'
    period      date NOT NULL,      -- first day of the period
    value       double precision,
    is_estimate boolean DEFAULT false,
    source_id   text,
    PRIMARY KEY (indicator, geo_code, period)
);

-- ───────────── geography
CREATE TABLE IF NOT EXISTS core.regions (
    code     text PRIMARY KEY,
    name_ru  text NOT NULL,
    name_kz  text,
    geom     geometry(MultiPolygon, 4326)
);

CREATE TABLE IF NOT EXISTS core.objects (       -- points of interest in Oskemen
    id       text PRIMARY KEY,
    kind     text NOT NULL,     -- stack | tets | plant | school | hospital | clinic | bridge | station | district
    name     text NOT NULL,
    geom     geometry(Point, 4326) NOT NULL,
    attrs    jsonb DEFAULT '{}'::jsonb,
    source_id text
);

-- ───────────── insights
CREATE TABLE IF NOT EXISTS core.problems (
    slug        text PRIMARY KEY,
    city        text NOT NULL DEFAULT 'oskemen',
    title       text NOT NULL,
    domain      text NOT NULL,
    severity    real NOT NULL,
    summary     text NOT NULL,
    location    geometry(Point, 4326),
    zone        geometry(Polygon, 4326),
    detected_by text,
    payload     jsonb NOT NULL DEFAULT '{}'::jsonb,   -- metrics, why-tree, charts, receipt, scene
    updated_at  timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.solutions (
    id           text PRIMARY KEY,
    problem_slug text REFERENCES core.problems(slug) ON DELETE CASCADE,
    title        text NOT NULL,
    capex_kzt    double precision,
    payload      jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS core.cost_analogs (    -- real projects used to estimate costs
    id        text PRIMARY KEY,
    name      text NOT NULL,
    city      text,
    year      integer,
    cost_kzt  double precision,
    unit      text,             -- 'project' | 'per_bed' | 'per_seat' | 'per_km' | 'per_m2'
    url       text
);

CREATE TABLE IF NOT EXISTS core.news (
    url        text PRIMARY KEY,
    ts         timestamptz,
    title      text NOT NULL,
    source     text,
    topic      text,            -- classified domain
    sentiment  real             -- -1..1
);

-- ───────────── DATA additions (additive)
-- 5-day hourly weather forecast incl. 850 hPa (Open-Meteo), replaced on every fetch
CREATE TABLE IF NOT EXISTS core.weather_forecast (
    ts           timestamptz PRIMARY KEY,
    temp_2m      real,
    temp_850     real,
    wind_speed   real,
    wind_dir     real,
    pressure     real,
    humidity     real,
    precip       real,
    inversion    boolean,
    source_id    text,
    fetched_at   timestamptz,
    blh          real,      -- boundary layer height, m
    model        text
);
-- extra provenance columns on the weather history (boundary-layer height, which NWP model)
ALTER TABLE core.weather_hourly ADD COLUMN IF NOT EXISTS blh real;      -- boundary layer height, m (ERA5/GFS)
ALTER TABLE core.weather_hourly ADD COLUMN IF NOT EXISTS model text;    -- 'era5' | 'gfs'

-- 5-day hourly CAMS air-quality forecast for Oskemen
CREATE TABLE IF NOT EXISTS core.air_forecast (
    ts         timestamptz PRIMARY KEY,
    pm25 real, pm10 real, so2 real, no2 real, co real, o3 real,
    source_id  text,
    fetched_at timestamptz
);

-- building footprints (Microsoft GlobalMLBuildingFootprints), heights estimated (h_est)
CREATE TABLE IF NOT EXISTS core.buildings (
    id        integer PRIMARY KEY,
    area_m2   real NOT NULL,
    h         real,              -- estimated height, m (see app/etl/buildings.py)
    h_est     boolean DEFAULT true,
    geom      geometry(Polygon, 4326),
    centroid  geometry(Point, 4326)
);
CREATE INDEX IF NOT EXISTS buildings_geom_gix ON core.buildings USING gist (geom);
CREATE INDEX IF NOT EXISTS buildings_centroid_gix ON core.buildings USING gist (centroid);

-- НМУ (неблагоприятные метеоусловия) announcements / high-pollution episodes
CREATE TABLE IF NOT EXISTS core.nmu_events (
    date       date NOT NULL,
    city       text NOT NULL DEFAULT 'oskemen',
    source_url text NOT NULL,
    title      text,
    kind       text DEFAULT 'nmu',     -- nmu | high_pollution | exceedance
    value      double precision,       -- e.g. exceedance count when parsed from a bulletin
    PRIMARY KEY (date, city, source_url)
);

-- ───────────── least-privilege role for the AI agent's SQL tool
-- (cloud: the password is replaced from READER_PASSWORD by the bootstrap; weak-password policies are tolerated here)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'qala_reader') THEN
    CREATE ROLE qala_reader LOGIN PASSWORD 'qala_reader';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'qala_reader not created here: %', SQLERRM;
END $$;
GRANT USAGE ON SCHEMA core, mart TO qala_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA core, mart TO qala_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA core GRANT SELECT ON TABLES TO qala_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA mart GRANT SELECT ON TABLES TO qala_reader;
ALTER ROLE qala_reader SET statement_timeout = '5s';
ALTER ROLE qala_reader SET default_transaction_read_only = on;
