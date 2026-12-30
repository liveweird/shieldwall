#!/bin/sh
# Run from the repository root with ~/Downloads/red_axe.glb
set -eu
exec sh tools/assets/import-sculpt.sh red-axe "$@"
