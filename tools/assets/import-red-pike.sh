#!/bin/sh
# Run from the repository root with ~/Downloads/red_pike.glb
set -eu
exec sh tools/assets/import-sculpt.sh red-pike "$@"
