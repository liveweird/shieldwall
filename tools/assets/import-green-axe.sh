#!/bin/sh
# Run from the repository root with ~/Downloads/green_axe.glb
set -eu
exec sh tools/assets/import-sculpt.sh axe "$@"
