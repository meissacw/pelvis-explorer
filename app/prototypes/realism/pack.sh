#!/usr/bin/env bash
# Compress geometry (meshopt); textures are already WebP.
cd "$(dirname "$0")/models" || exit 1
for l in illustration dissection; do ../../../../pipeline/node_modules/.bin/gltf-transform meshopt $l.glb $l.min.glb --level medium & done; wait; ls -l
