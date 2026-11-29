#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

if [ -x "$DIR/runtime/node" ]; then
  exec "$DIR/runtime/node" "$DIR/server/dist/stop.js"
else
  exec node "$DIR/server/dist/stop.js"
fi
