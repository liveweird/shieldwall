#!/bin/sh
set -eu
docker compose run --build --rm -T assets sh -ec '
  npm install --prefix /workspace/tools --no-fund --no-audit --no-save --package-lock=false meshoptimizer@0.25.0 sharp@0.34.5
  node tools/assets/generate-imported-warrior-lods.mjs "$@"
' generate-imported-warrior-lods "$@"
