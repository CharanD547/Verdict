#!/usr/bin/env bash
# Reusable headless Blender entry point for the Verdict creative lab.
#
#   tools/blender-lab.sh inspect frontend/artwork/closing-instrument.blend
#   tools/blender-lab.sh render  <scene.blend> <out.png> [--samples 64 --width 1600 --height 900 --camera NAME]
#   tools/blender-lab.sh glb     <scene.blend> <out.glb> [options]
#
# Extra options are passed straight to tools/blender_lab.py; --receipt PATH
# writes the JSON receipt. Override the binary with BLENDER_EXE if needed.
#
# The scene is opened read-only: Blender is run with --background, never saves,
# and --factory-startup keeps the operator's own preferences untouched.
set -euo pipefail

BLENDER_EXE="${BLENDER_EXE:-/c/Users/tld/DevOS/environment/DevOS-Next/tools/portable/blender/blender.exe}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HELPER="$REPO_ROOT/tools/blender_lab.py"

if [ "$#" -lt 2 ]; then
  sed -n '2,13p' "${BASH_SOURCE[0]}"
  exit 64
fi

if [ ! -x "$BLENDER_EXE" ]; then
  echo "blender-lab: not executable: $BLENDER_EXE" >&2
  exit 69
fi

MODE="$1"; SCENE="$2"; shift 2
if [ ! -f "$SCENE" ]; then
  echo "blender-lab: no such scene: $SCENE" >&2
  exit 66
fi

exec "$BLENDER_EXE" --background --factory-startup "$SCENE" \
  --python "$HELPER" -- "$MODE" "$@"
