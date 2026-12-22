#!/usr/bin/env bash
# Rebuild the realism sample: both looks in parallel, compress, bundle one HTML. Usage: build_realism_sample.sh [scale]
set -e
cd "$(dirname "$0")/../.."
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
for l in illustration dissection; do
  "$B" -b pipeline/build/30_model.blend --python pipeline/prototypes/realism_sample.py -- app/prototypes/realism/models "${1:-1}" $l 2>&1 | grep -E "Error|line [0-9]|glb|DONE" &
done; wait
bash app/prototypes/realism/pack.sh | tail -4
cd app && node prototypes/realism/build.mjs
