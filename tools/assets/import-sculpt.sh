#!/bin/sh
# Shared container entry point for the measured Shieldwall sculpts.
set -eu
case "$1" in
  pike|axe|bow|sword) role=green-$1 ;;
  red-pike|red-axe|red-bow|red-sword) role=$1 ;;
  *) echo "Expected pike, axe, bow, sword, red-pike, red-axe, red-bow or red-sword" >&2; exit 1 ;;
esac
source_file=${2:?Supply the original sculpt}
test -f "$source_file" || { echo "Missing file: $source_file" >&2; exit 1; }
source_dir=$(cd "$(dirname "$source_file")" && pwd)
docker compose run --build --rm -T -v "$source_dir/$(basename "$source_file"):/input.glb:ro" -e "ROLE=$role" assets sh -ec '
  npm install --prefix /workspace/tools --no-fund --no-audit --no-save --package-lock=false meshoptimizer@0.25.0 sharp@0.34.5
  node tools/assets/import-"$ROLE".mjs /input.glb
'
