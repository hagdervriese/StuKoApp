#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

PORT="${PORT:-8080}"

echo ""
echo "========================================================"
echo "  StuKoApp wird gestartet / Starting StuKoApp..."
echo "  Dieses Fenster bitte offen lassen, solange gearbeitet"
echo "  wird (oder Autostart in den Einstellungen aktivieren)."
echo "========================================================"
echo ""

# Browser im Hintergrund nach kurzer Pause oeffnen (nur wenn Desktop-Session aktiv)
if command -v xdg-open >/dev/null 2>&1 && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
  (sleep 2 && xdg-open "http://localhost:${PORT}" >/dev/null 2>&1 || true) &
fi

if [ -x "$DIR/runtime/node" ]; then
  exec "$DIR/runtime/node" "$DIR/server/dist/main.js"
else
  exec node "$DIR/server/dist/main.js"
fi
