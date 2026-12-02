# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont


bundle = Path(__file__).parent
evidence = json.loads((bundle / 'verification.json').read_text())
result = evidence['result']
joint = evidence['request']['joint']
lower, upper, step = evidence['request']['range']
coarse = [*range(lower, upper, step), upper]
assert len(coarse) == result['posesSampled']
row = next(row for row in result['collidingPoses'] if row['pose'][joint] == upper)
contact = next(row for row in row['contacts'] if {row['partA'], row['partB']} == {'bar', 'pin'})
pair = next(row for row in result['walks'][0]['overlaps'] if {row['partA'], row['partB']} == {'bar', 'pin'})
resolution = pair['stretches'][0]['startResolution']

ink, muted, accent = '#edf4fe', '#acbfd1', '#ffbc90'
sans = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
mono = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def frame(stage):
    image = Image.new('RGB', (1280, 720), '#101b2c')
    draw = ImageDraw.Draw(image)

    def label(x, y, text, size, color=ink, code=False):
        draw.text((x, y), text, font=ImageFont.truetype(mono if code else sans, size), fill=color)

    label(64, 51, 'Check for collision at the travel limit', 43)
    label(66, 117, 'Local kernelCAD engine replay · hinge stop fixture', 23, muted)
    draw.rounded_rectangle((64, 175, 1216, 630), radius=20, fill='#192b43')
    draw.line((128, 312, 1152, 312), fill='#6683a4', width=3)
    label(104, 217, f'Requested range  {lower}° to {upper}°', 30)

    for angle in coarse:
        x = 128 + round(1024 * (angle - lower) / (upper - lower))
        endpoint = angle == upper
        fill = accent if endpoint and stage > 0 else muted
        dot = (x - 8, 304, x + 8, 320)
        if endpoint and stage == 0:
            draw.ellipse(dot, fill='#192b43', outline=muted, width=2)
        else:
            draw.ellipse(dot, fill=fill)
        label(x - 15, 340, f'{angle}°', 20, fill)

    if stage == 0:
        label(104, 431, f'Sweep the hinge with a {step}° step.', 31)
        label(104, 495, 'verify({ check: "swept-collision", joint: "swing",', 22, muted, True)
        label(104, 534, f'         range: {evidence["request"]["range"]} }})', 22, muted, True)
    elif stage == 1:
        label(104, 431, f'Checked {result["posesSampled"]} coarse poses, including the {upper}° limit.', 31)
        label(104, 501, f'The last interval is {upper - coarse[-2]}°.', 27, accent)
    else:
        label(104, 425, f'Collision at {upper}° · {contact["partA"]} / {contact["partB"]}', 34, accent)
        label(104, 484, f'Measured overlap  {contact["volumeMm3"]:g} mm³', 28)
        label(104, 539, f'Overlap entry bracket  {resolution:g}°', 24, muted)

    label(66, 659, 'Sampled CAD geometry validation', 19, muted)
    return image


with TemporaryDirectory(dir=bundle) as temp:
    for stage in range(3):
        frame(stage).save(Path(temp) / f'{stage}.png')
    subprocess.run([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/3',
        '-i', str(Path(temp) / '%d.png'), '-r', '24', '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(bundle / 'demo.mp4'),
    ], check=True)
