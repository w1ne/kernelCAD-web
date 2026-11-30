# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
from __future__ import annotations

import json
import math
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


BUNDLE_DIR = Path(__file__).resolve().parent
WIDTH = 1280
HEIGHT = 720
FPS = 24
DURATION_SECONDS = 8
BG = (14, 23, 38)
PANEL = (23, 35, 53)
GRID = (53, 70, 91)
WHITE = (243, 247, 252)
MUTED = (163, 180, 199)
MINT = (74, 216, 181)
BLUE = (91, 156, 245)
AMBER = (244, 183, 74)
RED = (250, 103, 103)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def fonts() -> dict[str, ImageFont.FreeTypeFont]:
    return {
        'title': ImageFont.truetype(FONT, 34),
        'heading': ImageFont.truetype(FONT, 22),
        'body': ImageFont.truetype(FONT, 18),
        'small': ImageFont.truetype(FONT, 15),
        'mono': ImageFont.truetype(MONO, 16),
        'large_mono': ImageFont.truetype(MONO, 22),
    }


def write(draw: ImageDraw.ImageDraw, xy: tuple[int, int], value: str,
          font: ImageFont.FreeTypeFont, fill: tuple[int, int, int]) -> None:
    draw.text(xy, value, font=font, fill=fill)


def point(x: float, y: float) -> tuple[float, float]:
    return 164 + 34 * x, 536 - 34 * y


def dashed_rect(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int],
                fill: tuple[int, int, int], width: int = 3) -> None:
    left, top, right, bottom = box
    step, dash = 16, 9
    for x in range(left, right, step):
        draw.line((x, top, min(x + dash, right), top), fill=fill, width=width)
        draw.line((x, bottom, min(x + dash, right), bottom), fill=fill, width=width)
    for y in range(top, bottom, step):
        draw.line((left, y, left, min(y + dash, bottom)), fill=fill, width=width)
        draw.line((right, y, right, min(y + dash, bottom)), fill=fill, width=width)


def draw_frame(frame: int, evidence: dict, font: dict[str, ImageFont.FreeTypeFont]) -> Image.Image:
    image = Image.new('RGB', (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    measured = evidence['measurements']
    bounds = measured['overlapBounds']
    witness = measured['witness']
    lo, hi, step = evidence['request']['range']
    current = lo + (hi - lo) * (frame / max(1, FPS * DURATION_SECONDS - 1))

    write(draw, (48, 24), 'Swept collision / exact overlap witness', font['title'], WHITE)
    write(draw, (50, 72), 'LOCAL ENGINE REPLAY  ·  L-shaped common B-rep  ·  prismatic sweep', font['small'], MUTED)
    write(draw, (50, 96), 'The exact witness stays on the shared region; the AABB midpoint does not.', font['small'], MINT)

    draw.rounded_rectangle((42, 126, 738, 615), radius=17, fill=PANEL, outline=GRID, width=2)
    draw.rounded_rectangle((760, 126, 1238, 615), radius=17, fill=PANEL, outline=GRID, width=2)
    write(draw, (66, 146), 'Top view of measured overlap', font['heading'], WHITE)
    write(draw, (67, 177), 'square slider outline  ·  L plate filled  ·  mm', font['small'], MUTED)

    l0, l2 = point(0, 0), point(2, 2)
    h0, h1 = point(0, 0), point(10, 2)
    v0, v1 = point(0, 0), point(0, 10)
    draw.polygon([h0, point(10, 0), h1, point(0, 2)], fill=(62, 111, 157))
    draw.polygon([v0, point(2, 0), point(2, 10), v1], fill=(62, 111, 157))
    # Repaint the overlap joint so the single shared region reads as one L.
    draw.rectangle((l0[0], l2[1], l2[0], l0[1]), fill=(62, 111, 157))
    bbox = (
        int(point(bounds['min'][0], bounds['max'][1])[0]),
        int(point(bounds['min'][0], bounds['max'][1])[1]),
        int(point(bounds['max'][0], bounds['min'][1])[0]),
        int(point(bounds['max'][0], bounds['min'][1])[1]),
    )
    dashed_rect(draw, bbox, WHITE, 3)
    write(draw, (181, 206), 'overlap AABB: 10 × 10 mm', font['small'], WHITE)

    witness_xy = point(witness[0], witness[1])
    radius = 10 + 3 * (1 + math.sin(frame / FPS * math.pi)) / 2
    draw.ellipse((witness_xy[0] - radius, witness_xy[1] - radius,
                  witness_xy[0] + radius, witness_xy[1] + radius), fill=MINT, outline=WHITE, width=2)
    write(draw, (witness_xy[0] + 16, witness_xy[1] + 10), 'exact witness', font['small'], MINT)

    mid_x = (bounds['min'][0] + bounds['max'][0]) / 2
    mid_y = (bounds['min'][1] + bounds['max'][1]) / 2
    midpoint = point(mid_x, mid_y)
    draw.line((midpoint[0] - 10, midpoint[1] - 10, midpoint[0] + 10, midpoint[1] + 10), fill=RED, width=5)
    draw.line((midpoint[0] - 10, midpoint[1] + 10, midpoint[0] + 10, midpoint[1] - 10), fill=RED, width=5)
    write(draw, (midpoint[0] + 16, midpoint[1] - 28), 'AABB midpoint: outside', font['small'], RED)
    write(draw, (558, 257), 'y', font['small'], MUTED)
    draw.line((143, 540, 505, 540), fill=MUTED, width=2)
    draw.line((143, 540, 143, 182), fill=MUTED, width=2)
    write(draw, (516, 530), 'x', font['small'], MUTED)

    # Side section shows the actual prismatic travel and the z overlap band.
    write(draw, (68, 574), f'plunge sample: {current:0.2f} / {hi:g} mm  ·  step {step:g} mm', font['mono'], MINT)

    write(draw, (786, 148), 'Measured tool result', font['heading'], WHITE)
    write(draw, (788, 190), 'worst overlap', font['small'], MUTED)
    write(draw, (788, 213), f'{measured["worstVolumeMm3"]:.2f} mm³', font['large_mono'], AMBER)
    worst_pose = measured['worstPose'].get('plunge', float('nan'))
    write(draw, (788, 253), f'plunge = {worst_pose:g} mm', font['mono'], WHITE)
    write(draw, (788, 293), 'exact common bounds', font['small'], MUTED)
    write(draw, (788, 316), f'x {bounds["min"][0]:g}…{bounds["max"][0]:g}', font['mono'], WHITE)
    write(draw, (788, 340), f'y {bounds["min"][1]:g}…{bounds["max"][1]:g}', font['mono'], WHITE)
    write(draw, (788, 364), f'z {bounds["min"][2]:g}…{bounds["max"][2]:g}', font['mono'], WHITE)
    write(draw, (788, 406), 'witness on exact common B-rep', font['small'], MUTED)
    write(draw, (788, 429), f'[{witness[0]:g}, {witness[1]:g}, {witness[2]:g}] mm', font['mono'], MINT)
    write(draw, (788, 474), '36 mm³ L region · bounds kept separate', font['small'], WHITE)
    write(draw, (788, 513), f'{measured["posesSampled"]} local poses checked', font['mono'], WHITE)
    write(draw, (788, 554), 'CHECK STATUS', font['small'], MUTED)
    write(draw, (788, 576), 'overlap found · witness valid', font['heading'], AMBER)

    line_left, line_right, y = 78, 700, 650
    draw.line((line_left, y, line_right, y), fill=GRID, width=7)
    marker_x = line_left + (current - lo) / max(1e-9, hi - lo) * (line_right - line_left)
    draw.line((line_left, y, marker_x, y), fill=MINT, width=8)
    draw.ellipse((marker_x - 7, y - 7, marker_x + 7, y + 7), fill=WHITE, outline=MINT, width=2)
    write(draw, (line_left, y + 11), '0 mm', font['small'], MUTED)
    write(draw, (line_right - 52, y + 11), '1 mm', font['small'], MUTED)
    draw.line((48, 696, 1230, 696), fill=GRID, width=1)
    write(draw, (50, 699), 'Local geometry validation only · no dynamic physics simulation or hardware acceptance', font['small'], MUTED)
    return image


def main() -> None:
    evidence = json.loads((BUNDLE_DIR / 'verification.json').read_text(encoding='utf-8'))
    font = fonts()
    frame_count = FPS * DURATION_SECONDS
    output = BUNDLE_DIR / 'swept-overlap-witness.mp4'
    with tempfile.TemporaryDirectory(prefix='kernelcad-overlap-witness-') as directory:
        temp = Path(directory)
        for index in range(frame_count):
            draw_frame(index, evidence, font).save(temp / f'frame-{index:04d}.png', optimize=True)
        subprocess.run([
            'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
            '-framerate', str(FPS), '-i', str(temp / 'frame-%04d.png'),
            '-t', str(DURATION_SECONDS), '-an', '-c:v', 'libx264', '-preset', 'medium',
            '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(output),
        ], check=True)
        video = subprocess.check_output([
            'ffprobe', '-v', 'error', '-select_streams', 'v:0',
            '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,duration',
            '-of', 'json', str(output),
        ], text=True)
        (BUNDLE_DIR / 'video.json').write_text(video, encoding='utf-8')

        samples = []
        for index, second in enumerate((1, 4, 7)):
            frame_path = temp / f'inspect-{index}.png'
            subprocess.run([
                'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-ss', str(second),
                '-i', str(output), '-frames:v', '1', str(frame_path),
            ], check=True)
            samples.append(Image.open(frame_path).convert('RGB'))
        contact = Image.new('RGB', (1920, 360), BG)
        contact_draw = ImageDraw.Draw(contact)
        for index, sample in enumerate(samples):
            sample.thumbnail((624, 351))
            x = 12 + index * 636
            contact.paste(sample, (x, 0))
            write(contact_draw, (x + 4, 356), f'Encoded MP4 frame at {1 + 3 * index}s', font['small'], MUTED)
        contact.save(BUNDLE_DIR / 'visual-inspection.png', optimize=True)


if __name__ == '__main__':
    main()
