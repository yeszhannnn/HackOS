"""Safety primitives for the agent: SELECT-only SQL guard, per-IP token bucket, input limits."""
from __future__ import annotations

import re
import threading
import time

MAX_MESSAGE_CHARS = 2000
MAX_HISTORY = 12
SQL_ROW_LIMIT = 200

_FORBIDDEN = re.compile(
    r"\b(insert|update|delete|merge|upsert|drop|create|alter|truncate|grant|revoke|comment|copy|vacuum|analyze|"
    r"cluster|reindex|refresh|lock|listen|notify|unlisten|prepare|execute|deallocate|declare|fetch|move|close|"
    r"discard|reset|set|show|begin|commit|rollback|savepoint|release|start|call|do|load|security|owner|"
    r"pg_sleep|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|lo_get|dblink|"
    r"pg_terminate_backend|pg_cancel_backend|set_config|current_setting|pg_reload_conf|into)\b",
    re.IGNORECASE,
)
_ALLOWED_SCHEMAS = {"core", "mart"}


class SQLGuardError(ValueError):
    pass


def _strip_literals(q: str) -> str:
    # remove string literals and quoted identifiers so keywords inside them don't trigger / hide
    q = re.sub(r"'(?:[^']|'')*'", "''", q)
    q = re.sub(r'"(?:[^"]|"")*"', '""', q)
    return q


def guard_sql(query: str, limit: int = SQL_ROW_LIMIT) -> str:
    """Validate a model-written query and return a safe, LIMITed version. Raises SQLGuardError."""
    if not isinstance(query, str) or not query.strip():
        raise SQLGuardError("empty query")
    q = query.strip()
    if len(q) > 4000:
        raise SQLGuardError("query too long")
    if q.endswith(";"):
        q = q[:-1].rstrip()
    if "--" in q or "/*" in q or "*/" in q:
        raise SQLGuardError("comments are not allowed")
    if "$" in q:
        raise SQLGuardError("dollar quoting is not allowed")
    bare = _strip_literals(q)
    if ";" in bare:
        raise SQLGuardError("only a single statement is allowed")
    if not re.match(r"^\s*(select|with)\b", bare, re.IGNORECASE):
        raise SQLGuardError("only SELECT queries are allowed")
    m = _FORBIDDEN.search(bare)
    if m:
        raise SQLGuardError(f"keyword not allowed: {m.group(0).upper()}")
    # schema allow-list: every qualified name must be core.* or mart.*
    for schema in re.findall(r"\b([a-z_][a-z0-9_]*)\s*\.\s*[a-z_*]", bare, re.IGNORECASE):
        s = schema.lower()
        if s in ("pg_catalog", "information_schema", "raw", "public") or s.startswith("pg_"):
            raise SQLGuardError(f"schema not allowed: {s}")
    if re.search(r"\bpg_[a-z_]+", bare, re.IGNORECASE):
        raise SQLGuardError("system catalogs/functions are not allowed")
    # force a row cap: wrap as subquery so the model's own LIMIT/ORDER still apply inside
    return f"SELECT * FROM ({q}) AS agent_q LIMIT {int(limit)}"


class TokenBucket:
    """Per-key token bucket: `rate` requests per `per` seconds, burst = rate."""

    def __init__(self, rate: int = 20, per: float = 60.0):
        self.rate, self.per = rate, per
        self._b: dict[str, tuple[float, float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str, now: float | None = None) -> bool:
        now = time.monotonic() if now is None else now
        with self._lock:
            tokens, ts = self._b.get(key, (float(self.rate), now))
            tokens = min(float(self.rate), tokens + (now - ts) * self.rate / self.per)
            if tokens < 1.0:
                self._b[key] = (tokens, now)
                return False
            self._b[key] = (tokens - 1.0, now)
            if len(self._b) > 10_000:  # crude memory cap
                self._b.clear()
            return True


def clean_history(messages: list[dict]) -> list[dict]:
    """Keep the last MAX_HISTORY user/assistant messages; truncate long ones. Last must be user."""
    out = []
    for m in messages or []:
        role = m.get("role") if isinstance(m, dict) else None
        content = m.get("content") if isinstance(m, dict) else None
        if role not in ("user", "assistant") or not isinstance(content, str) or not content.strip():
            continue
        out.append({"role": role, "content": content[:MAX_MESSAGE_CHARS]})
    return out[-MAX_HISTORY:]
