"""Qala AI — Decision Intelligence API.

Routers by owner:
  routers/data.py      — data pipeline, sources, regions, problems/solutions read API
  routers/analytics.py — models: plume, NMU forecast, correlations, scenarios
  routers/agent.py     — AI agent (GPT-6 Luna, tool calling, SSE)
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import open_pool
from app.routers import agent, analytics, data


@asynccontextmanager
async def lifespan(_: FastAPI):
    open_pool()
    yield


app = FastAPI(title="Qala AI", version="1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

app.include_router(data.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(agent.router, prefix="/api")


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}
