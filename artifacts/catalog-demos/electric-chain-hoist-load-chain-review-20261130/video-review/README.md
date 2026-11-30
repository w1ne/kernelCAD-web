# Video inspection — 30 November 2026

The final H.264 MP4 was probed and five frames were extracted at three-second
intervals. The inspected contact sheet covers the audit, before image, source
change, after image and local checks. The verification slide initially clipped
long status lines; the demo source was changed to wrap them, then the MP4 and
frames were regenerated and inspected again.

The final file is 720 × 640, 24 fps, 15 seconds, H.264 with `yuv420p`. The
source change and after slides remain readable at native size. Their footer
states that this is a local render, the branch is not deployed and no hardware
acceptance is claimed. `build-demo.sh` regenerates the MP4, ffprobe record, five
keyframes and contact sheet; `make_contact_sheet.py` composes the inspected
frames.

Files retained here: [`contact-sheet.png`](contact-sheet.png),
[`ffprobe.json`](ffprobe.json), and the five extracted keyframes in
[`frames/`](frames/).
