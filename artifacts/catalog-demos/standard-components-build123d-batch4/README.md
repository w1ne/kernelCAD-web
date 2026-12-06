# Standard Components build123d batch 4

[Local evaluation demo](batch4-local-evaluation.mp4) shows each of the eleven existing assets exported through the build123d catalog evaluator and rendered from its GLB. The video is a local software rendering of the model output; it does not demonstrate a deployed page, simulation, manufacturing fit, or hardware acceptance. The [evaluation measurements](verification.json) record the default output.

Reproduce the 720 × 720 frames and the 24-second, 12 fps H.264 video from the repository root:

```sh
KERNELCAD_CAD_PYTHON=/home/andrii/.venvs/cadgenbench/bin/python3 npx tsx artifacts/catalog-demos/standard-components-build123d-batch4/capture.ts
ffmpeg -v error -y -framerate 1/2 -i artifacts/catalog-demos/standard-components-build123d-batch4/frames/%02d.png -c:v libx264 -preset ultrafast -threads 2 -pix_fmt yuv420p -r 12 -movflags +faststart artifacts/catalog-demos/standard-components-build123d-batch4/batch4-local-evaluation.mp4
```

The capture uses the default parameters, a 35° yaw and 22° pitch, and labels each asset as a local build123d evaluation. Inspection of one frame per segment confirmed visible silhouettes and readable labels, including the split collar's clamp screw, the timing pulley's teeth, and the V-belt pulley's two grooves.
