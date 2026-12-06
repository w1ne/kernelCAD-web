"""Replay the locally recorded catalog validation outputs and GLB images."""
from pathlib import Path
import json, subprocess
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
IDS = 'u-bracket angle-bracket base-mounting-plate beam-coupling blind-flange bulkhead-adapter cable-clamp cable-gland caster-wheel clevis-pin din-rail-end-stop din-rail-terminal-block din-rail door-hinge'.split()
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
regular = ImageFont.truetype(FONT, 24)
small = ImageFont.truetype(MONO, 19)
large = ImageFont.truetype(FONT, 34)
slides = HERE / 'frames'
slides.mkdir(exist_ok=True)
for index, name in enumerate(IDS):
    report = json.loads((HERE / f'{name}.txt').read_text().splitlines()[0])
    canvas = Image.new('RGB', (1280,720), '#f4ecd7')
    d = ImageDraw.Draw(canvas)
    d.text((34,25), 'Local build123d catalog evaluation · replay', font=large, fill='#1c3440')
    d.text((34,90), name, font=large, fill='#1c3440')
    preview = Image.open(HERE / f'{name}.png').convert('RGB').resize((512,512))
    canvas.paste(preview, (720,155))
    for i, line in enumerate([
        'Source: standard-components/',
        f'  {name}.py',
        '',
        'checkCatalogAsset.ts --png',
        'build123d / OpenCascade evaluation',
        f'Triangles: {report["triangles"]} / {report["budget"]}',
        f'Ground Z: {report["minUpM"]} m',
        '',
        'Result: GLB software preview',
        'Local validation; no hardware acceptance',
    ]):
        d.text((38,175+i*38), line, font=small, fill='#233844')
    canvas.save(slides / f'{index:02}.png')
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-framerate','1/3','-i',str(slides/'%02d.png'),'-c:v','libx264','-pix_fmt','yuv420p','-r','24','-movflags','+faststart',str(HERE/'batch1-local-evaluation.mp4')],check=True)
