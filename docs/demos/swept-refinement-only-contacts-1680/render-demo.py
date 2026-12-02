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
walk = result['walks'][0]
joint = walk['joint']
start, end, step = evidence['request']['range']
pin = next(pair for pair in walk['overlaps'] if {pair['partA'], pair['partB']} == {'bar', 'pin'})
angle = pin['worstPose'][joint]
row = next(row for row in result['collidingPoses'] if row['pose'][joint] == angle)
contact = next(contact for contact in row['contacts'] if {contact['partA'], contact['partB']} == {'bar', 'pin'})

ink, muted, accent = '#edf4fe', '#a8bbce', '#73e1bf'
plain = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
mono = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def slide(stage):
    image = Image.new('RGB', (1280, 720), '#101b2c')
    draw = ImageDraw.Draw(image)

    def label(x, y, text, size, color=ink, code=False):
        draw.text((x, y), text, font=ImageFont.truetype(mono if code else plain, size), fill=color)

    label(64, 47, 'Swept collision in a hinged assembly', 43)
    label(66, 111, 'Local kernelCAD engine replay', 24, muted)
    draw.rounded_rectangle((64, 172, 1216, 643), radius=20, fill='#192b43')

    def x(position):
        return 112 + round(1040 * (position - start) / (end - start))

    label(100, 206, 'Hinge travel', 25)
    draw.line((x(start), 323, x(end), 323), fill='#5c7899', width=3)
    for position in range(start, end + 1, step):
        center = x(position)
        draw.ellipse((center - 6, 317, center + 6, 329), fill=muted)
        label(center - 8, 346, f'{position}°', 20, muted)

    if stage >= 1:
        center = x(angle)
        draw.line((center, 291, center, 323), fill=accent, width=2)
        draw.ellipse((center - 9, 314, center + 9, 332), fill=accent)
        label(center - 36, 256, f'{angle:g}°', 24, accent)

    if stage == 0:
        label(100, 431, 'Sweep the hinge from 0° to 90° in 15° steps.', 31)
        label(101, 493, 'verify({ check: "swept-collision", joint: "swing", range: [0, 90, 15] })', 21, muted, True)
        label(100, 551, f'{result["posesSampled"]} coarse samples', 24, muted)
    elif stage == 1:
        label(100, 431, 'A refinement probe catches the bar hitting the pin.', 31)
        label(100, 492, f'Measured overlap  {contact["volumeMm3"]:g} mm³ at {angle:g}°', 29, accent)
        label(100, 551, f'{walk["refinementSamples"]} refinement probes across the sweep', 24, muted)
    else:
        label(100, 427, 'The same contact appears in the top-level result.', 29)
        label(101, 487, 'collidingPoses[]', 23, muted, True)
        label(101, 533, f'{joint} = {angle:g}°   {contact["partA"]} / {contact["partB"]}   {contact["volumeMm3"]:g} mm³', 30, accent, True)
    label(66, 666, 'Sampled CAD geometry validation', 19, muted)
    return image


with TemporaryDirectory(dir=bundle) as temp:
    for index in range(3):
        slide(index).save(Path(temp) / f'{index}.png')
    subprocess.run([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/3',
        '-start_number', '0', '-i', str(Path(temp) / '%d.png'), '-r', '24',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        str(bundle / 'demo.mp4'),
    ], check=True)
