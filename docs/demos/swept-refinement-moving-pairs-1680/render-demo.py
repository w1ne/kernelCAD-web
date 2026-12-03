# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont

bundle = Path(__file__).parent
baseline = json.loads((bundle / 'baseline.json').read_text())
evidence = json.loads((bundle / 'verification.json').read_text())
walk = evidence['sweep']['walks'][0]
pair = next(row for row in walk['overlaps'] if row['partA'] == 'output')
control = evidence['control']['collidingPoses'][0]
ink, muted, hit, pass_color = '#eff5fb', '#adc3dc', '#ffbc91', '#86e4c7'
sans = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
mono = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def frame(stage):
    canvas = Image.new('RGB', (1280, 720), '#111b2b')
    draw = ImageDraw.Draw(canvas)

    def label(x, y, message, size, color=ink, code=False, anchor=None):
        font = ImageFont.truetype(mono if code else sans, size)
        draw.text((x, y), message, font=font, fill=color, anchor=anchor)

    label(64, 46, 'A full turn between sweep samples', 46)
    label(67, 109, 'KernelCAD verify · local CAD geometry replay', 24, muted)
    draw.rounded_rectangle((64, 172, 1216, 630), radius=20, fill='#1b2b42')

    label(105, 208, 'Input angle', 23, muted)
    label(105, 293, 'Output angle', 23, muted)
    draw.line((330, 271, 1080, 271), fill='#65809e', width=3)
    coarse_lo, coarse_hi, step = evidence['request']['range']
    points = [(330, coarse_lo, 0), (1080, coarse_hi, 360)]
    if stage > 0:
        points.insert(1, (705, control['pose']['input'], 180))
    for x, input_angle, output_angle in points:
        color = hit if x == 705 else ink
        label(x, 208, f'{input_angle:g}°', 24, color, anchor='mt')
        draw.ellipse((x - 6, 265, x + 6, 277), fill=color)
        label(x, 293, f'{output_angle:g}°', 24, color, anchor='mt')

    if stage == 0:
        label(105, 387, 'Sweep the input of a 4:1 coupled arm.', 32)
        label(105, 458, 'verify({ check: "swept-collision", joint: "input",', 23, muted, True)
        label(105, 500, f'         range: [{coarse_lo}, {coarse_hi}, {step}] }})', 23, muted, True)
        label(105, 565, 'The output returns to the same orientation.', 24)
    elif stage == 1:
        label(105, 387, 'A probe catches the output arm at its stop.', 32)
        label(105, 460, f'45° single-pose check   {control["contacts"][0]["volumeMm3"]:g} mm³ overlap', 28, hit)
        names = {row['partA'] for row in baseline['sweep']['walks'][0]['overlaps']}
        label(105, 529, f'Before the fix   {", ".join(sorted(names))} stop only in the sweep report', 25, muted)
    else:
        label(105, 387, 'The sweep now reports both stops.', 32)
        label(105, 454, f'Output arm and stop   {pair["worstVolumeMm3"]:g} mm³ at {pair["worstPose"]["input"]:g}° input', 27, pass_color)
        label(105, 511, f'{evidence["sweep"]["posesSampled"]} coarse samples and {walk["refinementSamples"]} refinement probes', 25)
        label(105, 562, f'{walk["fixedPairs"]} static pairs left to the static interference check', 24, muted)
    label(67, 660, 'Sampled collision measurement', 19, muted)
    return canvas


with TemporaryDirectory(dir=bundle) as temp:
    for stage in range(3):
        frame(stage).save(Path(temp) / f'{stage}.png')
    subprocess.run([
        'ffmpeg', '-v', 'error', '-y', '-framerate', '1/4', '-i', str(Path(temp) / '%d.png'),
        '-r', '24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        str(bundle / 'demo.mp4'),
    ], check=True)
