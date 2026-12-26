#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$ROOT_DIR"

NO_LAUNCH=0
PORT="${PORT:-3847}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --no-launch)
      NO_LAUNCH=1
      shift
      ;;
    --port)
      PORT="$2"
      shift 2
      ;;
    *)
      echo "Unknown option: $1"
      echo "Usage: ./scripts/install.sh [--no-launch] [--port 3847]"
      exit 1
      ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "[OpenResearch] Node.js 18+ is required. Install it from https://nodejs.org/"
  exit 1
fi

NODE_VER="$(node -v)"
MAJOR="$(echo "$NODE_VER" | sed -E 's/^v([0-9]+).*/\1/')"
if [ "$MAJOR" -lt 18 ]; then
  echo "[OpenResearch] Node.js 18+ is required (found $NODE_VER)."
  exit 1
fi
echo "[OpenResearch] Using Node.js $NODE_VER"

echo "[OpenResearch] Installing server dependencies..."
(cd "$ROOT_DIR/server" && npm install)

echo "[OpenResearch] Installing client dependencies and building UI..."
(cd "$ROOT_DIR/client" && npm install && npm run build)

mkdir -p "$ROOT_DIR/server/data" "$ROOT_DIR/server/uploads"
chmod +x "$ROOT_DIR/Start-OpenResearch.sh" 2>/dev/null || true

echo "[OpenResearch] Installation complete!"

if [ "$NO_LAUNCH" -eq 1 ]; then
  echo "[OpenResearch] Run ./Start-OpenResearch.sh or npm start to launch."
  exit 0
fi

export PORT
URL="http://localhost:${PORT}"
echo "[OpenResearch] Launching server at ${URL} ..."

(
  sleep 2
  if command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
) &

exec node "$ROOT_DIR/server/index.js"
