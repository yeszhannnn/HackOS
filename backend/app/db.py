"""PostgreSQL access (psycopg 3 + connection pool). All SQL is parameterised."""
from contextlib import contextmanager
from typing import Any, Iterator

from psycopg import OperationalError, errors
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import settings

pool = ConnectionPool(
    settings.database_url,
    min_size=0,
    max_size=10,
    open=False,
    timeout=5,
    kwargs={"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 5},
)


@contextmanager
def conn() -> Iterator[Any]:
    # A serverless invocation can reach a handler without a warm startup worker.
    pool.open(wait=False)
    with pool.connection() as c:
        yield c


def fetch_all(sql: str, params: tuple | dict | None = None) -> list[dict]:
    with conn() as c:
        return list(c.execute(sql, params).fetchall())


def fetch_one(sql: str, params: tuple | dict | None = None) -> dict | None:
    with conn() as c:
        return c.execute(sql, params).fetchone()


def execute(sql: str, params: tuple | dict | None = None) -> None:
    with conn() as c:
        c.execute(sql, params)


def readiness() -> str:
    try:
        row = fetch_one("""SELECT EXISTS (SELECT 1 FROM core.sources)
                                  AND EXISTS (SELECT 1 FROM core.problems)
                                  AND EXISTS (SELECT 1 FROM core.air_hourly)
                                  AND EXISTS (SELECT 1 FROM core.weather_hourly) AS loaded""")
    except errors.UndefinedTable:
        return "schema_missing"
    except errors.InsufficientPrivilege:
        return "permission_denied"
    except OperationalError:
        return "unavailable"
    return "ready" if row and row["loaded"] else "snapshot_missing"
