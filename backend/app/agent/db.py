"""Read-only DB access for the agent (role qala_reader: default_transaction_read_only, 5 s timeout)."""
from __future__ import annotations

import threading
from typing import Any

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import settings

_pool: ConnectionPool | None = None
_lock = threading.Lock()


def pool() -> ConnectionPool:
    global _pool
    with _lock:
        if _pool is None:
            _pool = ConnectionPool(
                settings.database_url_readonly, min_size=0, max_size=6, open=False,
                kwargs={"row_factory": dict_row, "prepare_threshold": None},
                timeout=5,
            )
            _pool.open(wait=False)
    return _pool


def ro_fetch(sql: str, params: tuple | dict | None = None) -> list[dict[str, Any]]:
    # Transaction-scoped settings work with transaction poolers such as Neon.
    with pool().connection() as c, c.transaction():
        c.execute("SET TRANSACTION READ ONLY")
        c.execute("SET LOCAL statement_timeout = '5s'")
        return list(c.execute(sql, params).fetchall())
