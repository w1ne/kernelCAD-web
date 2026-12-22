# Swept collision refinement count

The [nine-second MP4](demo.mp4) replays the local in-process API against a hinge assembly. An infinite `refineRounds` is rejected before sampling; a count of 2 measures two bisection poses and reports a 3.75° boundary bracket at the 0.01 mm³ overlap cutoff. The sweep finds a 1.173 mm³ overlap between the base and bar. This is local geometry evidence, not a deployed or hardware acceptance test.

The [capture source](capture-demo.mts) defines the assembly and requests, and [verification.json](verification.json) retains the results, runtime and source hashes. The [video metadata](video.json) records the decoded stream properties.

```sh
npx tsx docs/demos/swept-refine-rounds-1680/capture-demo.mts
python3 docs/demos/swept-refine-rounds-1680/render-demo.py
ffmpeg -v error -i docs/demos/swept-refine-rounds-1680/demo.mp4 -f null -
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,nb_frames,duration -of json docs/demos/swept-refine-rounds-1680/demo.mp4
```
