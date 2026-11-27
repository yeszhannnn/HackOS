"""Qala AI — Decision Intelligence API.

Routers by owner:
  routers/data.py      — data pipeline, sources, regions, problems/solutions read API
  routers/analytics.py — models: plume, NMU forecast, correlations, scenarios
  routers/agent.py     — AI agent (GPT-6 Luna, tool calling, SSE)
"""
from contextlib import asynccontextmanager

import secrets

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import open_pool
from app.routers import agent, analytics, data


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        open_pool()
    except Exception as e:  # noqa: BLE001 — keep the API up (health, docs) even if the DB is not reachable yet
        print("database not reachable at startup:", type(e).__name__, e)
    yield


app = FastAPI(title="Qala AI", version="1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"(http://(localhost|127\.0\.0\.1):\d+)|(https://[a-z0-9-]+\.vercel\.app)",
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

app.include_router(data.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(agent.router, prefix="/api")


@app.post("/api/admin/bootstrap")
def bootstrap(x_admin_token: str = Header(default="")) -> dict:
    """One-time load of the committed snapshot into a fresh cloud database (Neon on Vercel)."""
    if not settings.admin_token or not secrets.compare_digest(x_admin_token, settings.admin_token):
        raise HTTPException(status_code=403, detail="forbidden")
    from app.etl.load_snapshot import apply_schema
    from app.etl.run_all import run
    from app.insights.build import load_snapshot as load_insights

    from psycopg import sql as pgsql

    from app.etl.base import connect

    with connect() as c:  # least-privilege role for the agent's SQL tool, password from env
        exists = c.execute("SELECT 1 FROM pg_roles WHERE rolname = 'qala_reader'").fetchone()
        verb = "ALTER" if exists else "CREATE"
        c.execute(pgsql.SQL(verb + " ROLE qala_reader LOGIN PASSWORD {}").format(pgsql.Literal(settings.reader_password)))
    apply_schema()
    res = run(offline=True)
    load_insights()
    return {"ok": True, "rows": {k: v for k, v in res.items()}}


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}
