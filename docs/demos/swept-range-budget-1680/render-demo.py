# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from PIL import Image, ImageDraw, ImageFont

bundle = Path(__file__).parent
capture = json.loads((bundle / 'verification.json').read_text())
rejected, corrected = capture['rejected'], capture['corrected']
hit = next(p for p in corrected['result']['collidingPoses'] if p['pose']['swing'] == 25)
contact = next(p for p in hit['contacts'] if p['partA'] == 'bar' and p['partB'] == 'pin')
sans = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
mono = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'

def frame(stage, request, outcome, detail, note):
    image = Image.new('RGB', (1280, 720), '#101b2c')
    draw = ImageDraw.Draw(image)
    def label(x, y, value, size, color='#edf4fe', code=False):
        draw.text((x, y), value, font=ImageFont.truetype(mono if code else sans, size), fill=color)
    label(64, 50, 'Swept collision: range size', 48)
    label(66, 122, stage, 27, '#acc1d9')
    draw.rounded_rectangle((64, 191, 1216, 401), radius=20, fill='#192b43')
    label(101, 218, 'verify', 25, '#acc1d9', True)
    label(101, 267, 'check: "swept-collision", joint: "swing"', 31, code=True)
    label(101, 323, f'range: {request}', 31, code=True)
    label(66, 454, outcome, 39, '#ffbc90')
    label(67, 521, detail, 27)
    label(67, 649, note, 22, '#acc1d9')
    return image

frames = [
    frame('Local MCP replay · requested range', '[0, 1, 1e-10]', rejected['result']['errorCode'],
          'At most 2,000 coarse poses per joint.', 'Range refused before allocating pose samples.'),
    frame('Corrected range · local MCP replay', '[0, 25, 15]', f'Collision at {hit["pose"]["swing"]}°',
          f'bar / pin · {contact["volumeMm3"]:g} mm³ measured overlap',
          f'{corrected["result"]["posesSampled"]} coarse poses checked · sampled CAD geometry'),
]
with TemporaryDirectory(dir=bundle) as temp:
    for i, image in enumerate(frames):
        image.save(Path(temp) / f'{i}.png')
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1/4',
                    '-i', str(Path(temp) / '%d.png'), '-r', '24', '-c:v', 'libx264', '-crf', '22',
                    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(bundle / 'demo.mp4')], check=True)
