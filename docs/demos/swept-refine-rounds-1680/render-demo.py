# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from PIL import Image, ImageDraw, ImageFont

bundle = Path(__file__).parent
evidence = json.loads((bundle / 'verification.json').read_text())
walk = evidence['valid']['result']['walks'][0]
pair = walk['overlaps'][0]


def frame(stage, request, outcome, detail):
    image = Image.new('RGB', (1280, 720), '#101b2c')
    draw = ImageDraw.Draw(image)

    def label(x, y, value, size, color='#edf4fe', mono=False):
        font = 'DejaVuSansMono' if mono else 'DejaVuSans'
        draw.text((x, y), value, font=ImageFont.truetype(f'{font}.ttf', size), fill=color)

    label(64, 50, 'Swept collision: refinement count', 45)
    label(66, 122, stage, 27, '#acc1d9')
    draw.rounded_rectangle((64, 191, 1216, 401), radius=20, fill='#192b43')
    label(98, 225, 'Hinge sweep: 15° to 30° in 15° steps', 29)
    label(98, 302, request, 28, mono=True)
    label(66, 454, outcome, 38, '#ffbc90')
    label(67, 521, detail, 26)
    label(67, 649, 'Local in-process replay · sampled CAD geometry', 22, '#acc1d9')
    return image


frames = (
    frame('Reject a count that cannot terminate', 'refineRounds: Infinity', evidence['rejected']['code'],
          'Expected an integer from 0 to 64.'),
    frame('Measure the same hinge with a valid count', 'refineRounds: 2',
          f"{pair['partA']} / {pair['partB']} overlap at 30°", f"Volume {pair['worstVolumeMm3']:.3f} mm³"),
    frame('Two bisections refine the overlap boundary', 'refineRounds: 2',
          f"{walk['refinementSamples']} refinement positions measured",
          f"Boundary bracket: {pair['stretches'][0]['startResolution']:g}° at 0.01 mm³ cutoff"),
)
with TemporaryDirectory(dir=bundle) as temp:
    for index, image in enumerate(frames):
        image.save(Path(temp) / f'{index}.png')
    subprocess.run([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/3',
        '-i', str(Path(temp) / '%d.png'), '-r', '24', '-c:v', 'libx264', '-crf', '22',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(bundle / 'demo.mp4'),
    ], check=True)
