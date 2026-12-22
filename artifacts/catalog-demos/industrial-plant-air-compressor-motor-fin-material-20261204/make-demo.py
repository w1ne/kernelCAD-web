#!/usr/bin/env python3
"""Create a local replay of source-generated preview and color-control evidence."""
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
frames = HERE / 'video-inputs'
frames.mkdir(exist_ok=True)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 23)
bold = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 31)
small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 19)

def slide(title, caption, files):
    canvas = Image.new('RGB', (1280, 720), '#eef3f8')
    d = ImageDraw.Draw(canvas)
    d.text((40, 25), title, font=bold, fill='#192d3b')
    d.text((40, 77), caption, font=small, fill='#3c5260')
    width = 1150 // len(files)
    for i, (filename, label) in enumerate(files):
        image = Image.open(HERE / filename).convert('RGB')
        image.thumbnail((width - 20, 500))
        x = 50 + width * i + (width - image.width) // 2
        canvas.paste(image, (x, 135))
        d.text((50 + width * i + 12, 640), label, font=font, fill='#192d3b')
    d.text((40, 691), 'Local software-rendered GLB replay; no deployed, simulation or hardware claim.', font=small, fill='#3c5260')
    return canvas

slides = [
    slide('1 / Baseline and local fix', 'The source-generated compressor preview before and after the motor-fin material change.', [('before/preview.png', 'Before: receiver color'), ('after/preview.png', 'After: motor paint')]),
    slide('2 / Independent material controls', 'Re-run source with motorPaint blue and receiverSteel red; both are rendered from the resulting GLB.', [('after/preview.png', 'Default parameters'), ('after/variant.png', 'Edited color parameters')]),
]
for i, image in enumerate(slides, 1): image.save(frames / f'{i:02}.png')
subprocess.run(['ffmpeg', '-y', '-framerate', '1/5', '-i', str(frames / '%02d.png'), '-r', '30', '-c:v', 'libx264', '-crf', '23', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(HERE / 'review.mp4')], check=True)
