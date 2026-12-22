# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont


bundle = Path(__file__).parent
baseline = json.loads((bundle / 'baseline.json').read_text())
current = json.loads((bundle / 'verification.json').read_text())
old = baseline['overflow']
rejected = current['overflow']
zero = current['zero']
seven = current['seven']
hit, = zero['result']['collidingPoses']
contact, = hit['contacts']


def frame(stage, data, outcome, detail):
    image = Image.new('RGB', (1280, 720), '#101b2c')
    draw = ImageDraw.Draw(image)

    def label(x, y, text, size, color='#edf4fe', code=False):
        font = 'DejaVuSansMono' if code else 'DejaVuSans'
        draw.text((x, y), text, font=ImageFont.truetype(f'{font}.ttf', size), fill=color)

    label(64, 50, 'Swept collision on a hinge stop', 49)
    label(66, 122, stage, 27, '#acc1d9')
    draw.rounded_rectangle((64, 191, 1216, 401), radius=20, fill='#192b43')
    label(101, 225, 'verify · swept-collision · swing at 25°', 30)
    label(101, 302, f'"collision_tolerance_mm3": {data["cutoffLiteral"]}', 30, code=True)
    label(66, 454, outcome, 40, '#ffbc90')
    label(67, 521, detail, 27)
    label(67, 649, 'Local MCP replay · sampled CAD geometry', 22, '#acc1d9')
    return image


frames = (
    frame('Baseline', old, f'ok: {str(old["result"]["ok"]).lower()}',
          f'{old["result"]["posesSampled"]} pose checked · no overlap reported'),
    frame('With cutoff validation', rejected, rejected['result']['errorCode'],
          'Use a finite nonnegative cutoff in mm³.'),
    frame('Valid cutoff · 0 mm³', zero, f'Collision at {hit["pose"]["swing"]}°',
          f'{contact["partA"]} / {contact["partB"]} · {contact["volumeMm3"]:g} mm³ measured overlap'),
    frame('Valid cutoff · 7 mm³', seven, f'ok: {str(seven["result"]["ok"]).lower()}',
          'The measured overlap falls below the requested cutoff.'),
)

with TemporaryDirectory(dir=bundle) as temp:
    for index, image in enumerate(frames):
        image.save(Path(temp) / f'{index}.png')
    subprocess.run([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/3',
        '-i', str(Path(temp) / '%d.png'), '-r', '24', '-c:v', 'libx264', '-crf', '22',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(bundle / 'demo.mp4'),
    ], check=True)
