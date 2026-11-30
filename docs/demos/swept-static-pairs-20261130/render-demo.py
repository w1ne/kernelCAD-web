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
DURATION_SECONDS = 7
BG = (14, 23, 38)
PANEL = (23, 35, 53)
GRID = (53, 70, 91)
WHITE = (243, 247, 252)
MUTED = (163, 180, 199)
MINT = (74, 216, 181)
BLUE = (91, 156, 245)
RED = (250, 103, 103)
AMBER = (244, 183, 74)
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
    return 176 + 8 * x, 508 - 8 * y


def draw_frame(frame: int, evidence: dict, font: dict[str, ImageFont.FreeTypeFont]) -> Image.Image:
    image = Image.new('RGB', (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    static = evidence['measurements']['static']
    swept = evidence['measurements']['swept']
    lo, hi, step = evidence['request']['range']
    current = lo + (hi - lo) * frame / max(1, FPS * DURATION_SECONDS - 1)

    write(draw, (48, 22), 'Swept collision: report moving pairs', font['title'], WHITE)
    write(draw, (50, 69), 'LOCAL ENGINE REPLAY  ·  static interference and joint sweep', font['small'], MUTED)

    draw.rounded_rectangle((42, 112, 688, 616), radius=17, fill=PANEL, outline=GRID, width=2)
    draw.rounded_rectangle((708, 112, 1238, 616), radius=17, fill=PANEL, outline=GRID, width=2)
    write(draw, (66, 132), 'Assembly view · schematic', font['heading'], WHITE)
    write(draw, (67, 164), 'red = stationary overlap  ·  blue = swept bar', font['small'], MUTED)

    base_min, base_max = point(0, 0), point(20, 20)
    base_box = (int(base_min[0]), int(base_max[1]), int(base_max[0]), int(base_min[1]))
    draw.rectangle(base_box, fill=(55, 81, 111), outline=(171, 192, 218), width=3)
    write(draw, (base_box[0] + 12, base_box[1] + 10), 'base', font['small'], WHITE)

    clamp_min, clamp_max = point(2, 2), point(8, 8)
    clamp_box = (int(clamp_min[0]), int(clamp_max[1]), int(clamp_max[0]), int(clamp_min[1]))
    draw.rectangle(clamp_box, fill=RED, outline=WHITE, width=2)
    write(draw, (clamp_box[0] - 1, clamp_box[1] + 54), 'clamp', font['small'], WHITE)

    hinge = point(10, 10)
    angle = math.radians(current)
    direction = (math.cos(angle), -math.sin(angle))
    normal = (-direction[1], direction[0])
    end = (hinge[0] + 40 * 8 * direction[0], hinge[1] + 40 * 8 * direction[1])
    half_width = 3 * 8
    bar = [
        (hinge[0] + normal[0] * half_width, hinge[1] + normal[1] * half_width),
        (end[0] + normal[0] * half_width, end[1] + normal[1] * half_width),
        (end[0] - normal[0] * half_width, end[1] - normal[1] * half_width),
        (hinge[0] - normal[0] * half_width, hinge[1] - normal[1] * half_width),
    ]
    draw.polygon(bar, fill=BLUE, outline=WHITE)
    draw.ellipse((hinge[0] - 7, hinge[1] - 7, hinge[0] + 7, hinge[1] + 7), fill=WHITE, outline=BLUE, width=2)
    write(draw, (444, 188), f'swing = {current:0.0f}°', font['mono'], BLUE)

    draw.rounded_rectangle((66, 548, 666, 592), radius=10, fill=(47, 31, 42), outline=RED, width=2)
    write(draw, (82, 560), f'STATIC CHECK  ·  base / clamp  ·  {static["baseClampOverlapVolumeMm3"]:.0f} mm³', font['small'], WHITE)

    write(draw, (736, 134), 'Measured local result', font['heading'], WHITE)
    write(draw, (738, 179), 'Static interference', font['body'], RED)
    write(draw, (738, 207), f'base / clamp: {static["baseClampOverlapVolumeMm3"]:.2f} mm³', font['mono'], WHITE)
    write(draw, (738, 260), 'Swept-collision check', font['body'], MINT)
    write(draw, (738, 292), f'joint swing: {lo:g}° → {hi:g}°  ·  step {step:g}°', font['mono'], WHITE)
    write(draw, (738, 332), f'{swept["posesSampled"]} poses checked', font['mono'], WHITE)
    write(draw, (738, 372), f'{swept["movingPairs"]} moving pairs  ·  {swept["fixedPairs"]} fixed pair', font['mono'], WHITE)
    write(draw, (738, 416), f'{len(swept["collidingPoses"])} moving collisions reported', font['mono'], MINT)
    write(draw, (738, 463), 'fixed overlap stays in static result', font['small'], MUTED)
    write(draw, (738, 506), 'SWEEP STATUS', font['small'], MUTED)
    write(draw, (738, 530), 'ok = true', font['large_mono'], MINT if swept['ok'] else AMBER)
    write(draw, (738, 570), f'{len(swept["unknown"])} unknown poses', font['mono'], WHITE)

    draw.line((48, 649, 1230, 649), fill=GRID, width=7)
    marker_x = 48 + (current - lo) / max(1e-9, hi - lo) * (1230 - 48)
    draw.line((48, 649, marker_x, 649), fill=MINT, width=8)
    draw.ellipse((marker_x - 7, 642, marker_x + 7, 656), fill=WHITE, outline=MINT, width=2)
    write(draw, (50, 659), '0°', font['small'], MUTED)
    write(draw, (1192, 659), '90°', font['small'], MUTED)
    draw.line((48, 696, 1230, 696), fill=GRID, width=1)
    write(draw, (50, 699), 'Local geometry checks only · schematic travel · not physics, deployment, or hardware acceptance', font['small'], MUTED)
    return image


def main() -> None:
    evidence = json.loads((BUNDLE_DIR / 'verification.json').read_text(encoding='utf-8'))
    font = fonts()
    frame_count = FPS * DURATION_SECONDS
    output = BUNDLE_DIR / 'swept-static-pairs.mp4'
    with tempfile.TemporaryDirectory(prefix='kernelcad-static-pairs-') as directory:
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
        for index, second in enumerate((1, 3, 6)):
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
            write(contact_draw, (x + 4, 356), f'Encoded MP4 frame at {1 + 2 * index}s', font['small'], MUTED)
        contact.save(BUNDLE_DIR / 'visual-inspection.png', optimize=True)


if __name__ == '__main__':
    main()
