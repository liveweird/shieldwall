#!/bin/sh
# Run from the repository root with ~/Downloads/red_bow.glb
set -eu
exec sh tools/assets/import-sculpt.sh red-bow "$@"
