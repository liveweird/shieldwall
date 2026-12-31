#!/bin/sh
# Run from the repository root with ~/Downloads/pack_dromedary.glb.
set -eu
source_file=${1:?Supply the original pack dromedary GLB}
test -f "$source_file" || { echo "Missing file: $source_file" >&2; exit 1; }
source_dir=$(cd "$(dirname "$source_file")" && pwd)
docker compose run --build --rm -T -v "$source_dir/$(basename "$source_file"):/input.glb:ro" assets sh -ec '
  npm install --prefix /workspace/tools --no-fund --no-audit --no-save --package-lock=false sharp@0.34.5
  node tools/assets/import-pack-dromedary.mjs /input.glb
'
