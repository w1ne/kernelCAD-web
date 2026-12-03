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
old = baseline['reversed']
rejected = current['reversed']
corrected = current['corrected']
hit, = corrected['result']['collidingPoses']
contact, = hit['contacts']

ink, muted, accent = '#edf4fe', '#acc1d9', '#ffbc90'
sans = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
mono = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def frame(stage, data, outcome, detail, step):
    image = Image.new('RGB', (1280, 720), '#101b2c')
    draw = ImageDraw.Draw(image)

    def label(x, y, text, size, color=ink, code=False):
        draw.text((x, y), text, font=ImageFont.truetype(mono if code else sans, size), fill=color)

    label(64, 50, 'Swept collision on a hinge stop', 49)
    label(66, 122, stage, 27, muted)
    draw.rounded_rectangle((64, 191, 1216, 401), radius=20, fill='#192b43')
    label(101, 218, 'verify', 25, muted, True)
    label(101, 267, 'check: "swept-collision", joint: "swing"', 31, ink, True)
    label(101, 323, f'range: {data["range"]}', 31, ink, True)
    label(66, 454, outcome, 41, accent)
    label(67, 521, detail, 27)
    label(67, 649, step, 22, muted)
    return image


old_result = old['result']
old_ok = str(old_result['ok']).lower()
before = frame('Baseline · local MCP replay', old, f'ok: {old_ok}',
               f'{old_result["posesSampled"]} poses checked', 'Hinge stop fixture')
refusal = frame('With range validation · local MCP replay', rejected, rejected['result']['errorCode'],
                'Use a nonzero step toward the end pose.', 'The range was rejected before pose enumeration.')
pair = f'{contact["partA"]} / {contact["partB"]}'
after = frame('Corrected input · local MCP replay', corrected, f'Collision at {hit["pose"]["swing"]}°',
              f'{pair} · {contact["volumeMm3"]:g} mm³ measured overlap',
              f'{corrected["result"]["posesSampled"]} coarse poses checked · sampled CAD geometry')

with TemporaryDirectory(dir=bundle) as temp:
    for index, image in enumerate((before, refusal, after)):
        image.save(Path(temp) / f'{index}.png')
    subprocess.run([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/3',
        '-i', str(Path(temp) / '%d.png'), '-r', '24', '-c:v', 'libx264', '-crf', '22',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(bundle / 'demo.mp4'),
    ], check=True)
