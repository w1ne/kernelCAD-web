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
DURATION_SECONDS = 10
BG = (14, 23, 38)
PANEL = (23, 35, 53)
GRID = (53, 70, 91)
WHITE = (243, 247, 252)
MUTED = (163, 180, 199)
MINT = (74, 216, 181)
BLUE = (111, 172, 255)
PURPLE = (190, 150, 248)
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
        'large_mono': ImageFont.truetype(MONO, 21),
    }


def keeper_x(angle_deg: float) -> float:
    angle = math.radians(angle_deg)
    return 30 * math.cos(angle) + math.sqrt(100**2 - (30 * math.sin(angle) - 10) ** 2)


def point(x: float, z: float) -> tuple[float, float]:
    return (130 + x * 3.9, 545 - z * 3.9)


def write(draw: ImageDraw.ImageDraw, xy: tuple[int, int], value: str,
          font: ImageFont.FreeTypeFont, fill: tuple[int, int, int]) -> None:
    draw.text(xy, value, font=font, fill=fill)


def dashed_line(draw: ImageDraw.ImageDraw, a: tuple[float, float], b: tuple[float, float],
                fill: tuple[int, int, int], width: int = 5) -> None:
    length = math.dist(a, b)
    if length == 0:
        return
    dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
    step = 14
    pos = 0.0
    while pos < length:
        end = min(length, pos + step * 0.58)
        draw.line((a[0] + dx * pos, a[1] + dy * pos, a[0] + dx * end, a[1] + dy * end), fill=fill, width=width)
        pos += step


def draw_frame(frame: int, evidence: dict, font: dict[str, ImageFont.FreeTypeFont]) -> Image.Image:
    image = Image.new('RGB', (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    result = evidence['result']
    walk = next(item for item in result['walks'] if item['joint'] == 'handle')
    unknown = next(item for item in walk['unknown'] if item['reason'] == 'joint closure could not reach the sampled pose')
    failed_at = float(unknown['pose']['handle'])
    last_measured = failed_at - walk['step']

    write(draw, (50, 25), 'kernelCAD / swept loop stop', font['title'], WHITE)
    write(draw, (52, 73), 'LOCAL ENGINE REPLAY  ·  over-center latch  ·  BREP sweep', font['small'], MUTED)
    write(draw, (52, 97), 'A pose the loop cannot reach is reported unknown, never clear.', font['small'], MINT)

    draw.rounded_rectangle((42, 124, 748, 612), radius=17, fill=PANEL, outline=GRID, width=2)
    draw.rounded_rectangle((770, 124, 1238, 612), radius=17, fill=PANEL, outline=GRID, width=2)
    write(draw, (64, 145), 'Solved poses stop before the over-center point', font['heading'], WHITE)

    # A measured linkage illustration. The dashed red handle is the failed
    # requested pose; its link is deliberately not drawn as a solved pose.
    origin = point(0, 0)
    track_start, track_end = point(0, 10), point(160, 10)
    draw.line((*track_start, *track_end), fill=GRID, width=7)
    post_top_left, post_bottom_right = point(-8, 15), point(8, -7)
    draw.rounded_rectangle((*post_top_left, *post_bottom_right), radius=8, fill=(75, 92, 112), outline=WHITE, width=2)

    elapsed = frame / (FPS * 4.5)
    current = min(last_measured, -20 + max(0.0, min(1.0, elapsed)) * (last_measured + 20))
    write(draw, (64, 176), f'Measured handle: {current:05.1f}°', font['mono'], MINT)
    draw.rounded_rectangle((426, 174, 724, 239), radius=10, fill=(48, 31, 45), outline=RED, width=2)
    write(draw, (442, 184), f'Requested handle: {failed_at:g}°', font['small'], RED)
    write(draw, (442, 207), 'loop closure cannot solve this pose', font['small'], WHITE)
    angle = math.radians(current)
    tip_world = (30 * math.cos(angle), 30 * math.sin(angle))
    keeper_world = (keeper_x(current), 10)
    tip, keeper = point(*tip_world), point(*keeper_world)
    draw.line((*origin, *tip), fill=MINT, width=12)
    draw.line((*tip, *keeper), fill=PURPLE, width=10)
    draw.rounded_rectangle((keeper[0] - 17, keeper[1] - 17, keeper[0] + 17, keeper[1] + 17), radius=6, fill=BLUE, outline=WHITE, width=2)
    draw.ellipse((origin[0] - 9, origin[1] - 9, origin[0] + 9, origin[1] + 9), fill=WHITE, outline=BG, width=2)
    draw.ellipse((tip[0] - 7, tip[1] - 7, tip[0] + 7, tip[1] + 7), fill=WHITE, outline=BG, width=2)
    write(draw, (origin[0] - 30, origin[1] + 18), 'pivot', font['small'], MUTED)
    write(draw, (tip[0] - 27, tip[1] - 30), 'handle', font['small'], MINT)
    write(draw, (keeper[0] + 15, keeper[1] - 29), 'keeper', font['small'], BLUE)

    fail_angle = math.radians(failed_at)
    fail_tip = point(30 * math.cos(fail_angle), 30 * math.sin(fail_angle))
    dashed_line(draw, origin, fail_tip, RED, 4)
    draw.ellipse((fail_tip[0] - 8, fail_tip[1] - 8, fail_tip[0] + 8, fail_tip[1] + 8), fill=RED, outline=WHITE, width=2)

    write(draw, (64, 570), 'The schematic stops at the last solved linkage pose.', font['small'], MUTED)
    write(draw, (64, 589), 'The swept report values on the right come from the actual local BREP check.', font['small'], MUTED)

    write(draw, (798, 147), 'Sweep result', font['heading'], WHITE)
    write(draw, (798, 190), 'request', font['small'], MUTED)
    write(draw, (798, 212), 'handle  -20° → 120° / 2°', font['mono'], WHITE)
    write(draw, (798, 255), 'last measured pose', font['small'], MUTED)
    write(draw, (798, 278), f'handle = {last_measured:g}°', font['large_mono'], MINT)
    write(draw, (798, 322), 'loop solver stopped', font['small'], MUTED)
    write(draw, (798, 344), f'branch flip at {failed_at:g}°', font['mono'], AMBER)
    write(draw, (798, 385), 'walks[].unknown', font['small'], MUTED)
    write(draw, (798, 407), f'{{ handle: {failed_at:g} }}', font['large_mono'], RED)
    write(draw, (798, 448), 'reason', font['small'], MUTED)
    write(draw, (798, 470), 'joint closure could not reach', font['mono'], WHITE)
    write(draw, (798, 492), 'the sampled pose', font['mono'], WHITE)
    write(draw, (798, 540), 'CHECK STATUS', font['small'], MUTED)
    write(draw, (798, 562), 'incomplete · no clear claim', font['heading'], RED)

    line_left, line_right, y = 76, 711, 644
    draw.line((line_left, y, line_right, y), fill=GRID, width=7)
    # Zoom the timeline around the stop so the last measured and unknown
    # samples are visibly distinct; the exact requested range is in the panel.
    x_for = lambda value: line_left + (value + 20) / 30 * (line_right - line_left)
    draw.line((x_for(-20), y, x_for(last_measured), y), fill=MINT, width=9)
    draw.ellipse((x_for(last_measured) - 6, y - 6, x_for(last_measured) + 6, y + 6), fill=WHITE)
    draw.ellipse((x_for(failed_at) - 7, y - 7, x_for(failed_at) + 7, y + 7), fill=RED, outline=WHITE, width=2)
    write(draw, (line_left - 3, y + 13), '-20°', font['small'], MUTED)
    write(draw, (x_for(last_measured) - 122, y + 13), f'{last_measured:g}° last measured', font['small'], MINT)
    write(draw, (x_for(failed_at) + 10, y - 13), f'{failed_at:g}° unknown', font['small'], RED)
    write(draw, (line_right - 19, y + 13), '10°', font['small'], MUTED)

    draw.line((52, 696, 1228, 696), fill=GRID, width=1)
    write(draw, (54, 699), 'Local source validation only · no deployed behavior or hardware acceptance claimed', font['small'], MUTED)
    return image


def main() -> None:
    evidence = json.loads((BUNDLE_DIR / 'verification.json').read_text(encoding='utf-8'))
    font = fonts()
    frame_count = FPS * DURATION_SECONDS
    with tempfile.TemporaryDirectory(prefix='kernelcad-swept-loop-unknown-') as directory:
        temp = Path(directory)
        for index in range(frame_count):
            draw_frame(index, evidence, font).save(temp / f'frame-{index:04d}.png', optimize=True)
        output = BUNDLE_DIR / 'swept-loop-unknown.mp4'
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

        contact = Image.new('RGB', (1920, 400), BG)
        contact_draw = ImageDraw.Draw(contact)
        labels = ['0.5 s · moving on solved branch', '5.0 s · unknown pose reported', '8.5 s · no clear claim']
        for index, timestamp in enumerate((0.5, 5.0, 8.5)):
            frame_path = temp / f'inspect-{index}.png'
            subprocess.run([
                'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-ss', str(timestamp),
                '-i', str(output), '-frames:v', '1', str(frame_path),
            ], check=True)
            thumb = Image.open(frame_path).convert('RGB').resize((640, 360), Image.Resampling.LANCZOS)
            x = index * 640
            contact.paste(thumb, (x, 28))
            contact_draw.text((x + 12, 4), labels[index], font=font['small'], fill=WHITE)
        contact.save(BUNDLE_DIR / 'visual-inspection.png', optimize=True)


if __name__ == '__main__':
    main()
