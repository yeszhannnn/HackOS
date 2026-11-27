# DATA layer — READY

Rebuild offline: `cd backend && .venv/bin/python -m app.etl.load_snapshot [--reset]` (≈6 s, zero internet).
Live refresh: `.venv/bin/python -m app.etl.run_all [--source X] [--recent] [--offline]`. API: routers/data.py.

| table | rows | period | source / notes |
|---|---|---|---|
| core.air_hourly | 37 843 | 2022-08-01 → now | Open-Meteo Air Quality (CAMS global, ~40 km): pm25 pm10 so2 no2 co o3 µg/m³. CAMS under-estimates local smog (monthly PM2.5 6–16). |
| core.air_forecast | ~100 | next 5 days | CAMS forecast |
| core.weather_hourly | 43 003 | 2022-01-01 → now | `model`='era5' (2022-01 → 2023-11-19: no temp_850 → inversion NULL) / 'gfs' (2023-11-19 → now: temp_2m, temp_850, inversion). Cols: temp_2m, temp_850, wind_speed m/s, wind_dir°, pressure (MSL hPa), humidity %, precip mm, blh (boundary-layer height m), inversion = temp_850 > temp_2m. Read from Open-Meteo open data on AWS S3 (.om files) because the Open-Meteo HTTP APIs return 429 for our IP. |
| core.weather_forecast | ~120 | next 5 days | GFS (S3) or Open-Meteo forecast API; same columns + blh, model, fetched_at |
| core.river_daily | 33 042 | 1997-01-01 → +3 months (is_forecast) | GloFAS v4: river='irtysh' (49.925,82.625; mean 582 m³/s), 'ulba' (49.975,82.625; mean 75), 'irtysh_below_ulba' (49.975,82.525; mean 658) |
| core.buildings | 73 211 | MS footprints | id, area_m2, h (ESTIMATED, h_est=true, see etl/buildings.py), geom polygon, centroid (GiST) |
| core.regions | 16 | geoBoundaries 2017 | ISO codes KZ-VOS etc. PRE-2022 reform: no Abai/Zhetysu/Ulytau, Shymkent inside KZ-YUZ |
| core.observations / indicators | 201 / 6 | 1990–2024, geo_code='KZ' | World Bank: population, urban_share, pm25_exposure, gdp_per_capita, health_exp_gdp, life_expectancy |
| core.news | 600 | 2020-07 → 2026-11 | tengrinews.kz tag «Усть-Каменогорск» (30 pages): url, ts, title, topic (keyword classifier), sentiment (lexicon −1..1) |
| core.nmu_events | 27 | 2020 → 2026 | smog/НМУ headlines from the same news (kind nmu / high_pollution), source_url per row |
| core.sources, core.pipeline_runs | — | — | provenance + run log (rows, period, quality, status) |

Inversion physics: Oskemen ground ≈ 288 m (model cell), 850 hPa ≈ 1 450 m; normally 7–11 °C colder aloft,
so temp_850 > temp_2m = strong inversion. GFS share of inversion hours: Jan 61%, Feb 68%, Dec 57%, summer 12–22%.

Frontend files: `frontend/public/data/oskemen_buildings.geojson` (5.6 MB, 18 295 footprints ≥114 m² in 82.50–82.73E × 49.90–50.03N,
props {id, area_m2, h, h_est}), `frontend/public/data/kz_regions.geojson` (88 KB, props {code, name_ru, name_kz}).

Endpoints (prefix /api): GET /overview, /regions (problem_index: z-score composite of regional indicators — 0 for all
until regional stats are loaded), /problems?city=, /problems/{slug}, /solutions/{id} (read core.problems/solutions.payload),
/datalab/sources, /datalab/charts; POST /pipeline/run {source?} → SSE PipelineEvent (≈40 s, last 7 days, upsert).

Not done: regional official statistics (stat.gov.kz/taldau) → /regions problem_index is 0 everywhere; Kazhydromet PDF bulletin parsing.
