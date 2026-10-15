#!/usr/bin/env bash
# Start the KleverKlimb React (Vite) frontend dev server.
# Usage:  ./run_frontend.sh
set -euo pipefail
cd "$(dirname "$0")/frontend"
if [ ! -d node_modules ]; then
  echo "Installing frontend dependencies (first run)…"
  npm install
fi
exec npm run dev
