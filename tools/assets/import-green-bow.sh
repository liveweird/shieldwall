#!/bin/sh
# Run from the repository root with ~/Downloads/green_bow.glb
set -eu
exec sh tools/assets/import-sculpt.sh bow "$@"
