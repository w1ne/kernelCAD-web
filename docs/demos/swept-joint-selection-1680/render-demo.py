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
before = baseline['ball']
after = current['ball']
hinge = current['hinge']
hit, = hinge['result']['collidingPoses']
contact, = hit['contacts']


def frame(stage, model, data, outcome, detail):
    image = Image.new('RGB', (1280, 720), '#101b2c')
    draw = ImageDraw.Draw(image)

    def label(x, y, text, size, color='#edf4fe', code=False):
        font = 'DejaVuSansMono' if code else 'DejaVuSans'
        draw.text((x, y), text, font=ImageFont.truetype(f'{font}.ttf', size), fill=color)

    request = data['request']
    label(64, 50, 'Choosing a joint for swept collision', 48)
    label(67, 123, stage, 27, '#acc1d9')
    draw.rounded_rectangle((64, 187, 1216, 401), radius=20, fill='#192b43')
    label(101, 225, f'verify · swept-collision · {model}', 31)
    label(101, 302, f'joint: {request["joint"]!r}     range: {request["range"]}', 30, code=True)
    label(66, 451, outcome, 41, '#ffbc90')
    label(67, 523, detail, 27)
    label(67, 648, 'Local MCP replay · sampled CAD geometry', 23, '#acc1d9')
    return image


frames = (
    frame('Baseline', 'ball pivot', before, f'ok: {str(before["result"]["ok"]).lower()}',
          f'{before["result"]["posesSampled"]} poses measured'),
    frame('With joint validation', 'ball pivot', after, after['result']['errorCode'],
          'A scalar range needs a supported joint or mate.'),
    frame('Supported revolute mate', 'hinge stop', hinge, f'Collision at {hit["pose"]["swing"]}°',
          f'{hinge["result"]["posesSampled"]} poses measured · '
          f'{contact["partA"]} / {contact["partB"]} · {contact["volumeMm3"]:g} mm³ overlap'),
)

with TemporaryDirectory(dir=bundle) as temp:
    for index, image in enumerate(frames):
        image.save(Path(temp) / f'{index}.png')
    subprocess.run([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/3',
        '-i', str(Path(temp) / '%d.png'), '-r', '24', '-c:v', 'libx264', '-crf', '22',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(bundle / 'demo.mp4'),
    ], check=True)
