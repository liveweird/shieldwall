#!/bin/sh
# Usage from the repository root: sh tools/assets/import-green-pike.sh ~/Downloads/green_pike.glb
set -eu
source_file=${1:?Supply the original green_pike.glb}
test -f "$source_file" || { echo "Missing file: $source_file" >&2; exit 1; }
source_dir=$(cd "$(dirname "$source_file")" && pwd)
docker compose run --build --rm -T -v "$source_dir/$(basename "$source_file"):/input.glb:ro" assets sh -ec '
  npm install --prefix /workspace/tools --no-fund --no-audit --no-save --package-lock=false meshoptimizer@0.25.0 sharp@0.34.5
  node tools/assets/import-green-pike.mjs /input.glb
'
