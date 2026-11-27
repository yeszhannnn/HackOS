"""PostgreSQL access (psycopg 3 + connection pool). All SQL is parameterised."""
from contextlib import contextmanager
from typing import Any, Iterator

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import settings

pool = ConnectionPool(settings.database_url, min_size=1, max_size=10, open=False, kwargs={"row_factory": dict_row, "prepare_threshold": None})


def open_pool() -> None:
    pool.open(wait=True, timeout=10)


@contextmanager
def conn() -> Iterator[Any]:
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
