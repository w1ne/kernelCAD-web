#!/usr/bin/env python3
"""Record local catalog checks and make labelled replay videos of their results."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent
PYTHON = '/home/andrii/.venvs/cadgenbench/bin/python3'
IDS = sorted(p.stem for p in (ROOT / 'catalog/kits/electronics').glob('*.py'))
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def font(path, size):
    return ImageFont.truetype(path, size)


def card(title):
    image = Image.new('RGB', (1280, 720), '#101923')
    draw = ImageDraw.Draw(image)
    draw.text((42, 34), 'kernelCAD  /  electronics', font=font(BOLD, 27), fill='#8fd5ea')
    draw.text((42, 94), title, font=font(BOLD, 35), fill='#f4f6f7')
    draw.text((42, 670), 'Local validation replay  •  software-rendered GLB  •  no hardware acceptance',
              font=font(FONT, 18), fill='#a5b8c5')
    return image, draw


def main():
    env = dict(os.environ, KERNELCAD_CAD_PYTHON=PYTHON)
    records = []
    for asset_id in IDS:
        source = f'catalog/kits/electronics/{asset_id}.py'
        preview_file = tempfile.NamedTemporaryFile(suffix='.png')
        command = ['npx', 'tsx', 'scripts/checkCatalogAsset.ts', source, '--png', preview_file.name]
        run = subprocess.run(command, cwd=ROOT, env=env, text=True, capture_output=True, check=True)
        stats = json.loads(run.stdout.strip().splitlines()[0])
        if stats['minUpM'] != 0 or stats['triangles'] > stats['budget']:
            raise RuntimeError(f'{asset_id} failed grounding or budget')
        records.append({'id': asset_id, 'command': command, 'python': PYTHON,
                        'source_sha256': hashlib.sha256((ROOT / source).read_bytes()).hexdigest(),
                        'stdout': run.stdout, 'stderr': run.stderr, 'stats': stats})
        first, draw = card(asset_id + '  ·  evaluate source')
        draw.text((45, 181), 'KERNELCAD_CAD_PYTHON=' + PYTHON, font=font(MONO, 19), fill='#d4e4ec')
        draw.text((45, 224), '$ npx tsx scripts/checkCatalogAsset.ts', font=font(MONO, 22), fill='#fff')
        draw.text((45, 260), '  ' + source + ' --png <temporary.png>', font=font(MONO, 20), fill='#fff')
        draw.text((45, 346), 'OCCT catalog evaluation completed', font=font(BOLD, 28), fill='#80d6ad')
        draw.text((45, 395), f"{stats['triangles']} / {stats['budget']} triangles   |   {stats['materials']} material   |   base {stats['minUpM']} m",
                  font=font(FONT, 24), fill='#d4e4ec')
        second, draw = card(asset_id + '  ·  generated preview')
        preview = Image.open(preview_file.name).convert('RGB')
        preview_file.close()
        preview.thumbnail((790, 480), Image.Resampling.LANCZOS)
        second.paste(preview, (45, 160))
        draw.text((870, 214), 'Catalog preview', font=font(BOLD, 25), fill='#fff')
        draw.text((870, 265), f"{stats['triangles']} triangles", font=font(FONT, 22), fill='#d4e4ec')
        draw.text((870, 307), 'Default settings', font=font(FONT, 22), fill='#d4e4ec')
        draw.text((870, 349), 'Z-up, base on 0', font=font(FONT, 22), fill='#d4e4ec')
        with tempfile.TemporaryDirectory() as temp:
            one, two = Path(temp) / 'one.png', Path(temp) / 'two.png'
            first.save(one); second.save(two)
            subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
                            '-loop', '1', '-t', '3', '-framerate', '12', '-i', str(one),
                            '-loop', '1', '-t', '3', '-framerate', '12', '-i', str(two),
                            '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]',
                            '-map', '[v]', '-c:v', 'libx264', '-crf', '25', '-movflags', '+faststart',
                            str(HERE / f'{asset_id}.mp4')], check=True)
        print(asset_id, stats['triangles'], flush=True)
    (HERE / 'checks.json').write_text(json.dumps(records, indent=2) + '\n')


if __name__ == '__main__':
    main()
