# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont


bundle = Path(__file__).parent
evidence = json.loads((bundle / 'verification.json').read_text())
walk = evidence['sweep']['walks'][0]
pair = next(p for p in walk['overlaps'] if {p['partA'], p['partB']} == {'rail', 'slider'})
clear_pose = evidence['controlRequest']['range'][0]
ink, muted, hit, clear = '#f2f5fc', '#b6c8de', '#ffbc91', '#86e4c7'
sans = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
mono = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def axis_x(mm):
    return 125 + round(1030 * (mm - walk['from']) / (walk['to'] - walk['from']))


def frame(stage):
    image = Image.new('RGB', (1280, 720), '#111b2b')
    draw = ImageDraw.Draw(image)

    def label(x, y, message, size, color=ink, code=False, anchor=None):
        draw.text((x, y), message, font=ImageFont.truetype(mono if code else sans, size), fill=color, anchor=anchor)

    label(64, 50, 'A clear pose splits an overlap', 48)
    label(67, 117, 'Local kernelCAD replay · prismatic slider and stops', 24, muted)
    draw.rounded_rectangle((64, 181, 1216, 630), radius=20, fill='#1b2b42')
    label(105, 220, 'Rail / slider', 30)
    draw.line((axis_x(walk['from']), 346, axis_x(walk['to']), 346), fill='#65809e', width=3)

    def mark(value, color, caption):
        x = axis_x(value)
        draw.ellipse((x - 8, 338, x + 8, 354), fill=color)
        label(x, 374, caption, 22, color, anchor='mt')

    mark(walk['from'], hit, f'{walk["from"]:g}')
    mark(walk['to'], muted, f'{walk["to"]:g} mm')
    if stage >= 1:
        mark(clear_pose, clear, f'{clear_pose:g} clear')
    if stage == 2:
        _, second = pair['stretches']
        x0, x1 = axis_x(second['start']), axis_x(second['end'])
        draw.rounded_rectangle((x0, 338, x1, 354), radius=8, fill=hit)
        label((x0 + x1) // 2, 374, f'{second["start"]:g}–{second["end"]:g}', 22, hit, anchor='mt')

    if stage == 0:
        label(105, 440, 'Run a 30 mm sweep with two coarse samples.', 32)
        label(105, 505, 'verify({ check: "swept-collision", joint: "slide",', 23, muted, True)
        label(105, 546, f'         range: {evidence["request"]["range"]} }})', 23, muted, True)
    elif stage == 1:
        label(105, 440, f'{walk["refinementSamples"]} refinement probes check both moving pairs.', 32)
        label(105, 504, f'An independent check confirms clearance at {clear_pose:g} mm.', 27, clear)
    else:
        first, second = pair['stretches']
        label(105, 438, 'Two measured rail–slider overlap stretches', 32, hit)
        label(105, 496, f'{first["start"]:g} mm  ·  exit bracket {first["endResolution"]:g} mm', 25)
        label(105, 540, f'{second["start"]:g} to {second["end"]:g} mm  ·  exit bracket {second["endResolution"]:g} mm', 25)

    label(67, 660, 'Sampled CAD geometry validation', 19, muted)
    return image


with TemporaryDirectory(dir=bundle) as temp:
    for stage in range(3):
        frame(stage).save(Path(temp) / f'{stage}.png')
    subprocess.run([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/4',
        '-i', str(Path(temp) / '%d.png'), '-r', '24', '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(bundle / 'demo.mp4'),
    ], check=True)
