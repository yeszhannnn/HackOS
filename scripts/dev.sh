#!/usr/bin/env bash
# One-command local start: DB → snapshot load → API → web.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if command -v service >/dev/null && ! pg_isready -q -h localhost; then service postgresql start; fi

cd "$ROOT/backend"
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt -r requirements-dev.txt; }
[ -f .env ] || cp .env.example .env
.venv/bin/python -m app.etl.load_snapshot
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 &
API_PID=$!

cd "$ROOT/frontend"
[ -d node_modules ] || npm ci
npx vite --host --port 5173 &
WEB_PID=$!

trap 'kill $API_PID $WEB_PID 2>/dev/null' EXIT
echo "Qala AI → http://localhost:5173  (API http://localhost:8000/docs)"
wait
