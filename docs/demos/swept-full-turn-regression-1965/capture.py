#!/usr/bin/env python3
"""Capture the real positive control and known failing local regression."""
import json
from pathlib import Path
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFont

bundle = Path(__file__).resolve().parent
root = bundle.parents[2]
original = root / 'tests/unit/kinematic/checkSweptCollisionRefine.test.ts'
# Remove only the expected-failure marker to show the actual assertion failure.
with tempfile.NamedTemporaryFile(mode='w', suffix='.test.ts', prefix='swept-repro-', dir=original.parent, delete=False) as fixture:
    fixture.write(original.read_text().replace("it.fails('reports an overlapping moving pair", "it('reports an overlapping moving pair"))
    replay = Path(fixture.name)
try:
    command = ['npx', 'vitest', 'run', str(replay.relative_to(root)), '-t',
               'measures overlapping bar poses at both ends|reports an overlapping moving pair',
               '--reporter=verbose', '--no-color']
    result = subprocess.run(command, cwd=root, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if result.returncode != 1 or 'expected true to be false' not in result.stdout or '1 passed' not in result.stdout:
        raise SystemExit('Reproduction did not show both the positive control and the expected false-clear failure.\n' + result.stdout)
    (bundle / 'verification.txt').write_text('$ ' + ' '.join(command) + '\n' + result.stdout)
finally:
    replay.unlink(missing_ok=True)

regular = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 25)
heading = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 32)
small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 20)
def frame(path, title, lines):
    img = Image.new('RGB', (1280, 720), '#101a29')
    d = ImageDraw.Draw(img)
    d.text((64, 55), title, font=heading, fill='#b9e8ff')
    for i, line in enumerate(lines):
        d.text((64, 150 + 55 * i), line, font=regular, fill='#ffffff')
    d.text((64, 650), 'Local B-rep validation; no deployment or hardware claim.', font=small, fill='#a8bacb')
    img.save(path)
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    frame(tmp / '1.png', 'Reproduction: sampled full rotation', [
        'A hinged bar overlaps its base at 45° and 405°.',
        'Explicit pose check: both overlaps measured (PASS).',
        'Range check: 45° to 405°, one 360° step.',
    ])
    frame(tmp / '2.png', 'Actual regression result', [
        'FAIL: expected swept ok to be false; received true.',
        'Equal endpoint transforms caused the moving pair',
        'to be classified as fixed and its measured hits removed.',
        'Issue #1965 tracks the unresolved defect.',
    ])
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-t', '5', '-i', str(tmp / '1.png'),
                    '-loop', '1', '-t', '5', '-i', str(tmp / '2.png'), '-filter_complex',
                    '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]', '-map', '[v]',
                    '-r', '24', '-c:v', 'libx264', '-movflags', '+faststart', str(bundle / 'demo.mp4')], check=True)
probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,duration',
                        '-of', 'json', str(bundle / 'demo.mp4')], check=True, text=True, capture_output=True)
(bundle / 'video.json').write_text(json.dumps(json.loads(probe.stdout), indent=2) + '\n')
