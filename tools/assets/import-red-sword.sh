#!/bin/sh
# Run from the repository root with ~/Downloads/red_sword.glb
set -eu
exec sh tools/assets/import-sculpt.sh red-sword "$@"
