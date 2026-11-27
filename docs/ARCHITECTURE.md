# Qala AI — architecture & team contract

**Qala AI** is a Decision Intelligence system for the cities of Kazakhstan. Its interface is a 3D digital twin of the city.
Pilot city: **Oskemen (Ust-Kamenogorsk)**. Kazakhstan-wide data is shown as a region layer.

Case: HackOS 2.0 "Data Intelligence: from data to decisions". The system must:
1. collect and process data, 2. find patterns, 3. detect problems and their causes,
4. show results as charts, tables and diagrams, 5. suggest solutions based on data.

The pipeline is visible everywhere in the product:

```
СБОР → ОЧИСТКА → ЗАКОНОМЕРНОСТИ → ПРОБЛЕМЫ + ПРИЧИНЫ → РЕШЕНИЯ → ПРОВЕРКА (бэктест, Monte Carlo)
```

## Stack
| Layer | Tech | Why |
|---|---|---|
| 3D map | CesiumJS 1.147 + resium | A true globe with one camera from Earth to street; particles, water, post-processing. No keys needed (ESRI imagery + Terrarium terrain). |
| UI | React 19 + TS + Tailwind v4 + motion + Lenis | Components from react-bits, magicui, motion-primitives and prompt-kit (installed through the shadcn registry, see `frontend/components.json`). |
| Charts | ECharts 6 | Sankey, waterfall, heatmap and gauge all in one library. |
| API | FastAPI (Python 3.13) | Python is the natural language for data science: pandas, scipy, statsmodels. |
| DB | PostgreSQL 16 + PostGIS 3.4 | Geodata and time series in one place. The read-only role `qala_reader` serves the AI agent. |
| LLM | OpenAI `gpt-6-luna`, `reasoning.effort = none`, Responses API, function calling | Fast and cheap. The LLM orchestrates tools; **all numbers come from the DB and the models, never from the LLM**. |

## Repository layout and ownership
```
backend/
  app/main.py            (lead)   app, routers registration
  app/config.py, db.py   (lead)
  app/schemas.py         (lead)   pydantic mirror of frontend/src/types/contracts.ts
  db/schema.sql          (lead)   raw → core → mart
  app/etl/**             DATA     parsers, cleaning, loaders, snapshot
  app/routers/data.py    DATA     /api/overview /api/regions /api/problems /api/solutions /api/datalab/* /api/pipeline/run
  app/analytics/**       ANALYTICS models (plume, inversion, anomalies, forecast, scenarios, costs, monte carlo, health)
  app/routers/analytics.py ANALYTICS /api/plume /api/forecast/nmu /api/simulate /api/datalab/correlations
  app/agent/**, routers/agent.py  AGENT  /api/agent/chat (SSE)
  data/snapshot/**       DATA     committed offline snapshot (the demo must work without internet)
frontend/src/
  types/contracts.ts     (lead)   THE contract. Do not change it silently: tell the lead.
  store/app.ts           (lead)   zustand store + scene bus (dispatchScene)
  lib/api.ts             (lead)   typed API client + SSE reader
  map/**                 VFX      Cesium viewer, layers, effects, scene action executor
  ui/**, App.tsx         UI       shell, screens, popups, charts adapter, design system usage
  components/{reactbits,magicui,motion-primitives,prompt-kit,ui}/**  UI (installed library code)
  agent/**               AGENT    chat panel UI
```

## Rules for every contributor
- Stay in your folders. If you need a change in a shared file (contracts, store, api, main.py), keep it minimal and additive, and mention it in your report.
- **No fabricated data.** Every number in the product is either fetched/parsed from a real source, computed by a documented model, or explicitly marked `is_estimate: true` with its method. Cost estimates come from `core.cost_analogs`, which holds real projects with URLs.
- **Offline-first demo.** Every network parser writes to `backend/data/snapshot/`. The loader can rebuild the DB from the snapshot with no internet. The frontend must survive a dead API by showing graceful empty states, not white screens.
- **Security:** secrets only in `.env`; the agent uses the read-only DB role, a SELECT-only SQL guard, tool allow-list and rate limiting; parameterised SQL everywhere.
- **Performance:** at most one heavy WebGL effect besides Cesium may be mounted at a time. Unmount full-screen shader backgrounds before the city view. No per-instance WebGL components in lists.
- **Language:** product UI is Russian (Kazakh labels where cheap). Plain words first, numbers second. Grandma test: one main action per screen, icon + text buttons, ≥44 px targets, ≥16 px text.
- **Do not commit.** The lead commits and pushes after each feature.

## Running locally
```bash
# DB
service postgresql start
psql -U qala -d qala -f backend/db/schema.sql
# API
cd backend && .venv/bin/python -m app.etl.load_snapshot && .venv/bin/uvicorn app.main:app --reload --port 8000
# Web
cd frontend && npm run dev
```
