# Swept collision cutoff validation

The [12-second MP4](demo.mp4) replays local MCP `verify` calls at the [hinge stop fixture](../swept-refinement-only-contacts-1680/hinge-stop.kcad.ts)'s 25° pose. On `9e2a1c99c`, sending the JSON literal `1e309` as `collision_tolerance_mm3` produced an infinite cutoff. The sweep returned `ok: true` and no overlaps. The same input now returns `feature.invalid-args`. A cutoff of 0 mm³ reports 6 mm³ of overlap between `bar` and `pin`, and 7 mm³ filters that overlap out. The replay measures sampled CAD geometry locally.

The [baseline](baseline.json) and [updated](verification.json) transcripts contain the request fields, original numeric tokens, source hashes and MCP results. [Video metadata](video.json) records the decoded stream properties.

## Reproduce the replay

Run from the repository root with Node.js 24, project dependencies, Python Pillow, FFmpeg and DejaVu Sans installed.

```sh
npm run build:cli:bundle
node docs/demos/swept-volume-cutoff-1680/capture-demo.mts
python3 docs/demos/swept-volume-cutoff-1680/render-demo.py
ffmpeg -v error -i docs/demos/swept-volume-cutoff-1680/demo.mp4 -f null -
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,nb_frames,duration -of json docs/demos/swept-volume-cutoff-1680/demo.mp4
```

To regenerate the baseline, build the CLI from `9e2a1c99c` and run the capture script with `--baseline`.
