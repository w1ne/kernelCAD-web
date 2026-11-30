#!/usr/bin/env bash
set -euo pipefail

bundle=artifacts/catalog-demos/electric-chain-hoist-load-chain-review-20261130
python3 - "$bundle" <<'PY'
import json
import shutil
import sys
from pathlib import Path

root = Path.cwd()
bundle = Path(sys.argv[1])
source = Path("catalog/kits/industrial-plant/electric-chain-hoist.kcad.ts")
preview = Path("catalog/kits/industrial-plant/previews/electric-chain-hoist.png")
shutil.copy2(root / source, bundle / "after" / source.name)
shutil.copy2(root / preview, bundle / "after" / preview.name)
shutil.copy2(bundle / "before" / preview.name, bundle / "samples" / preview.name)
index = json.loads((root / "catalog/index.json").read_text(encoding="utf-8"))
row = next(asset for asset in index["assets"] if asset["id"] == "electric-chain-hoist")
(bundle / "after" / "index-row.json").write_text(
    json.dumps(row, indent=2) + "\n", encoding="utf-8"
)
PY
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
ffprobe -v error -show_streams -show_format -of json \
  "$bundle/electric-chain-hoist-load-chain-review.mp4" \
  > "$bundle/video-review/ffprobe.json"
extract_frame() {
  local number="$1"
  local timestamp="$2"
  ffmpeg -hide_banner -loglevel error -y -ss "$timestamp" \
    -i "$bundle/electric-chain-hoist-load-chain-review.mp4" \
    -frames:v 1 "$bundle/video-review/frames/frame-$number.png"
}
extract_frame 01 1.5
extract_frame 02 4.5
extract_frame 03 7.5
extract_frame 04 10.5
extract_frame 05 13.5
python3 "$bundle/video-review/make_contact_sheet.py"
