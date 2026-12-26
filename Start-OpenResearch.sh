#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PORT="${PORT:-3847}"
export PORT

if ! command -v node >/dev/null 2>&1; then
  echo "[OpenResearch] Node.js 18+ is required but was not found on PATH."
  echo "Install it from https://nodejs.org/ and run this launcher again."
  exit 1
fi

if [ ! -f "server/index.js" ]; then
  echo "[OpenResearch] Could not find server/index.js in $SCRIPT_DIR."
  exit 1
fi

if [ ! -d "server/node_modules/express" ]; then
  echo "[OpenResearch] Installing server dependencies..."
  (cd server && npm install --omit=dev)
fi

if [ ! -f "client/dist/index.html" ] && [ -f "client/package.json" ]; then
  echo "[OpenResearch] Built UI not found. Building client..."
  (
    cd client
    if [ ! -d "node_modules" ]; then
      npm install
    fi
    npm run build
  )
fi

URL="http://localhost:${PORT}"
echo "[OpenResearch] Starting server at ${URL}"

(
  sleep 2
  if command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
) &

exec node server/index.js
