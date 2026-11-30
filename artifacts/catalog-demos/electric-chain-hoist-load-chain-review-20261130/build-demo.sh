#!/usr/bin/env bash
set -euo pipefail

bundle=artifacts/catalog-demos/electric-chain-hoist-load-chain-review-20261130
python3 "$bundle/make_demo.py"
ffmpeg -hide_banner -y \
  -loop 1 -framerate 24 -t 3 -i "$bundle/slides/01-five-preview-audit.png" \
  -loop 1 -framerate 24 -t 3 -i "$bundle/slides/02-before.png" \
  -loop 1 -framerate 24 -t 3 -i "$bundle/slides/03-source-change.png" \
  -loop 1 -framerate 24 -t 3 -i "$bundle/slides/04-after.png" \
  -loop 1 -framerate 24 -t 3 -i "$bundle/slides/05-verification.png" \
  -filter_complex "[0:v][1:v][2:v][3:v][4:v]concat=n=5:v=1:a=0,format=yuv420p[v]" \
  -map "[v]" -r 24 -an -c:v libx264 -preset medium -crf 22 \
  -movflags +faststart "$bundle/electric-chain-hoist-load-chain-review.mp4"
