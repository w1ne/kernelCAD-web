#!/usr/bin/env python3
"""Run the focused local regression and render its actual test results."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

bundle = Path(__file__).resolve().parent
root = bundle.parents[2]
command = [
    'npx', 'vitest', 'run', 'tests/unit/kinematic/checkSweptCollisionRefine.test.ts',
    '-t', 'raises an unmeasured diagnostic', '--reporter=verbose', '--no-color',
]
result = subprocess.run(command, cwd=root, text=True, stdout=subprocess.PIPE,
                        stderr=subprocess.STDOUT, env={**os.environ, 'NO_COLOR': '1'})
(bundle / 'verification.txt').write_text('$ ' + ' '.join(command) + '\n' + result.stdout.rstrip() + '\n')
if result.returncode:
    raise SystemExit(result.returncode)
lines = [line.strip() for line in result.stdout.splitlines()
         if 'raises an unmeasured diagnostic' in line or 'Test Files' in line or 'Tests ' in line]
if len(lines) < 4:
    raise SystemExit('Expected passing test names and totals in the captured output')
lines = ['✓ ' + line.rsplit(' > ', 1)[-1] if ' > ' in line else line for line in lines]

regular = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 24)
bold = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 32)
small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 20)

def frame(title, body, footer, path):
    image = Image.new('RGB', (1280, 720), '#101a29')
    draw = ImageDraw.Draw(image)
    draw.text((64, 55), title, font=bold, fill='#b9e8ff')
    for index, line in enumerate(body):
        draw.text((64, 145 + index * 52), line, font=regular, fill='#ffffff')
    draw.text((64, 650), footer, font=small, fill='#a8bacb')
    image.save(path)

with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    frame('Local swept-collision regression', [
        'Real assembly: hinged bar and post',
        'Sweep: swing = 15° to 30°; midpoint probe = 22.5°',
        'Inject an exact-check failure or a loop-closure failure.',
        'Verify the walk marks 22.5° unknown and the diagnostic names it.',
    ], 'Local validation with injected failures; no deployed or hardware claim.', tmp / '01.png')
    frame('Actual focused test results', lines,
          'Source: checkSweptCollisionRefine.test.ts   |   local Vitest run', tmp / '02.png')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-t', '5', '-i', str(tmp / '01.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '02.png'), '-filter_complex',
                    '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]', '-map', '[v]',
                    '-r', '24', '-c:v', 'libx264', '-movflags', '+faststart',
                    str(bundle / 'demo.mp4')], check=True)
probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries',
                        'stream=codec_name,width,height,pix_fmt,r_frame_rate,duration',
                        '-of', 'json', str(bundle / 'demo.mp4')], check=True, text=True, capture_output=True)
(bundle / 'video.json').write_text(json.dumps(json.loads(probe.stdout), indent=2) + '\n')
