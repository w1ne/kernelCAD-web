# Measured clearance in a swept collision report

The local `verify` tool sweeps a prismatic slider across two stops on one rail and a longer stop on the other side. With coarse samples at 0 and 30 mm, the 12 refinement probes measure a clear rail–slider pose at 7.5 mm. The sweep reports a hit at 0 mm and a separate overlap from 15 to 15.9375 mm, with measured exit brackets of 7.5 and 0.46875 mm. A single-pose control also measures clearance at 7.5 mm.

The 12-second [MP4 replay](demo.mp4) shows the request, the clear pose, and the two reported stretches. Its captions describe local sampled CAD geometry validation. Production and hardware acceptance are outside this evidence.

From the repository root, using Node.js 24, Python with Pillow, and FFmpeg:

```sh
node --import tsx docs/demos/swept-measured-clear-gap-1680/capture-demo.mts
python3 docs/demos/swept-measured-clear-gap-1680/render-demo.py
ffmpeg -v error -i docs/demos/swept-measured-clear-gap-1680/demo.mp4 -f null -
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration -of json docs/demos/swept-measured-clear-gap-1680/demo.mp4
ffmpeg -v error -y -i docs/demos/swept-measured-clear-gap-1680/demo.mp4 -vf 'fps=1/4,scale=800:450,tile=1x3' -frames:v 1 docs/demos/swept-measured-clear-gap-1680/visual-inspection.png
```

The [verification record](verification.json) retains the full sweep and single-pose responses and source hashes. The fixture is [slider-stops.kcad.ts](slider-stops.kcad.ts). The [inspection sheet](visual-inspection.png) shows three decoded frames from the 1280×720 H.264 video at 24 fps.
