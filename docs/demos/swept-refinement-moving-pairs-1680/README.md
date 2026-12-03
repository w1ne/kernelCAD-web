# Coupled arm collision between coarse sweep samples

The input arm travels from 0° to 90° while its coupled output turns 360°. The output has the same orientation at both coarse samples. Refining the input arm’s stop contact checks the output at 45° input, where it overlaps its own stop by 48 mm³. The sweep reports that pair and pose in both `walks[].overlaps` and `collidingPoses`. The three fixed pairs between the base and stops remain in the static interference check.

The [12-second MP4](demo.mp4) shows the `verify` call, the direct 45° control and the corrected sweep report. The diagram shows the sampled joint angles. This is a replay of local CAD measurements at two coarse poses and six refinement poses. Production and hardware acceptance are outside this run.

## Replay

From the repository root with Node.js, Python Pillow, FFmpeg and DejaVu Sans installed:

```sh
node --import tsx docs/demos/swept-refinement-moving-pairs-1680/capture-demo.mts
python3 docs/demos/swept-refinement-moving-pairs-1680/render-demo.py
ffmpeg -v error -i docs/demos/swept-refinement-moving-pairs-1680/demo.mp4 -f null -
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration -of json docs/demos/swept-refinement-moving-pairs-1680/demo.mp4
ffmpeg -v error -y -i docs/demos/swept-refinement-moving-pairs-1680/demo.mp4 -vf 'fps=1/4,scale=800:450,tile=1x3' -frames:v 1 docs/demos/swept-refinement-moving-pairs-1680/visual-inspection.png
```

The [model](coupled-arms.kcad.ts) and [capture source](capture-demo.mts) reproduce the [corrected sweep and control](verification.json). The [baseline](baseline.json) captures the same requests on `01892e497`, where the sweep omits the output collision. Both records retain the source hashes. The [inspection sheet](visual-inspection.png) shows decoded frames from the 1280×720 H.264 video at 24 fps.
