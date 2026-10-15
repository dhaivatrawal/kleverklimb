#!/usr/bin/env bash
# Start the KleverKlimb FastAPI backend with auto-reload.
# Usage:  ./run_backend.sh
set -euo pipefail
cd "$(dirname "$0")"
exec venv/bin/uvicorn api.main:app --reload --port 8000
