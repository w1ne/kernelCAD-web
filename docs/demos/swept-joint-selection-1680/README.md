# Swept collision joint selection

The [nine-second MP4](demo.mp4) shows two local MCP requests using `verify({ check: 'swept-collision' })`. On baseline `dff1e9550`, explicitly selecting `pivot` in the [ball joint fixture](ball-pivot.kcad.ts) returned `ok: true` with zero measured poses. With joint validation, that request returns `feature.invalid-args` and identifies `opts.joint`. Selecting `swing` in the [hinge stop fixture](../swept-refinement-only-contacts-1680/hinge-stop.kcad.ts) measures three poses and reports 6 mm³ of overlap between the bar and pin at 25°.

The [baseline transcript](baseline.json) and [verification transcript](verification.json) record the local server invocation, source hashes and results. The hinge measurements cover sampled CAD geometry.

## Replay

Run from the repository root with Node.js 24, project dependencies, Python Pillow, FFmpeg and DejaVu Sans installed.

```sh
npm run build:cli:bundle
node docs/demos/swept-joint-selection-1680/capture-demo.mts
python3 docs/demos/swept-joint-selection-1680/render-demo.py
ffmpeg -v error -i docs/demos/swept-joint-selection-1680/demo.mp4 -f null -
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,nb_frames,duration -of json docs/demos/swept-joint-selection-1680/demo.mp4
```

To regenerate `baseline.json`, build from `dff1e9550` with the fixture and capture source available, then pass `--baseline` to the capture command.
