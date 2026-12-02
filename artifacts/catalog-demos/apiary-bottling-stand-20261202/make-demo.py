#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
FONT = Path('/usr/share/fonts/truetype/dejavu')
REGULAR = FONT / 'DejaVuSans.ttf'
BOLD = FONT / 'DejaVuSans-Bold.ttf'


def make_slide(path, title, caption, left, right):
    slide = Image.new('RGB', (1280, 720), '#162323')
    draw = ImageDraw.Draw(slide)
    draw.text((64, 34), 'kernelCAD    /    LOCAL CATALOG REBUILD', '#e4b770', ImageFont.truetype(BOLD, 18))
    draw.text((64, 70), title, '#f4f4ed', ImageFont.truetype(BOLD, 43))
    for x, (label, image) in zip((64, 651), (left, right)):
        draw.rounded_rectangle((x, 148, x + 565, 627), 13, fill='#ebf0f5')
        pic = Image.open(image).convert('RGB')
        pic.thumbnail((452, 420), Image.Resampling.LANCZOS)
        slide.paste(pic, (x + (565 - pic.width) // 2, 177))
        draw.text((x + 23, 596), label, '#192627', ImageFont.truetype(BOLD, 18))
    draw.text((64, 659), caption, '#e1e9e4', ImageFont.truetype(REGULAR, 22))
    slide.save(path)


with tempfile.TemporaryDirectory(prefix='kernelcad-bottling-demo-') as tmp:
    directory = Path(tmp)
    preview = ROOT / 'catalog/kits/apiary/previews/bottling-stand.png'
    views = HERE / 'inspect/channels/rgb'
    scenes = [
        ('Honey bottling stand', 'Regenerate the catalog preview from the edited kernelCAD source.',
         ('Previous catalog preview', HERE / 'before.png'), ('Regenerated catalog preview', preview), 5),
        ('Check the dispensing geometry', 'The spout clears the upper deck and sits directly over the open jar.',
         ('Front', views / 'front.png'), ('Right', views / 'right.png'), 5),
        ('Change jar height and finish', 'Re-export both variants. The jar stays centred under the outlet.',
         ('Bright stainless  /  85 mm', HERE / 'brightStainless.png'),
         ('Warm harvest  /  135 mm', HERE / 'warmHarvest.png'), 6),
    ]
    concat = []
    for index, (title, caption, left, right, duration) in enumerate(scenes):
        name = f'slide-{index}.png'
        make_slide(directory / name, title, caption, left, right)
        concat.extend((f"file '{name}'", f'duration {duration}'))
    concat.append(f"file '{name}'")
    (directory / 'frames.txt').write_text('\n'.join(concat) + '\n')
    subprocess.run([
        'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0',
        '-i', str(directory / 'frames.txt'), '-vf', 'fps=24,format=yuv420p',
        '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart',
        str(HERE / 'review-demo.mp4'),
    ], check=True)
