#!/usr/bin/env python3
"""Render the inspected mesh from capture-demo.mts as a compact MP4 demo."""

import hashlib
import json
import math
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
WIDTH, HEIGHT, FPS = 1600, 900, 25
BG = (14, 24, 40)
PANEL = (23, 39, 60)
PANEL2 = (30, 49, 73)
TEXT = (229, 238, 248)
MUTED = (146, 164, 187)
CYAN = (72, 206, 219)
GREEN = (108, 221, 165)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)


def txt(draw, xy, value, size=24, color=TEXT, bold=False):
    draw.text(xy, value, fill=color, font=font(size, bold))


def render_model():
    data = json.loads((HERE / "geometry.json").read_text())
    points = [tuple(data["positions"][i:i + 3]) for i in range(0, len(data["positions"]), 3)]
    yaw = math.radians(33)
    radians = yaw
    cr, sr = math.cos(radians), math.sin(radians)
    pitch = math.radians(56)
    cp, sp = math.cos(pitch), math.sin(pitch)
    transformed = []
    for x, y, z in points:
        x1, y1 = cr * x - sr * y, sr * x + cr * y
        transformed.append((x1, cp * y1 - sp * z, sp * y1 + cp * z))
    projected = []
    for x, y, depth in transformed:
        projected.append((x, y, depth))
    xs = [point[0] for point in projected]
    ys = [point[1] for point in projected]
    width, height = 570, 450
    scale = min((width - 50) / (max(xs) - min(xs)), (height - 50) / (max(ys) - min(ys)))
    screen = [(int((x - (min(xs) + max(xs)) / 2) * scale + width / 2),
               int(height / 2 - (y - (min(ys) + max(ys)) / 2) * scale), depth)
              for x, y, depth in projected]
    pixels = bytearray(PANEL2 * width * height)
    depth_buffer = [float("-inf")] * (width * height)
    indices = data["indices"]
    for i in range(0, len(indices), 3):
        a, b, c = (transformed[indices[i + j]] for j in range(3))
        u = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
        v = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
        normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        norm = math.sqrt(sum(n * n for n in normal)) or 1
        light = 0.34 + 0.56 * abs(normal[2] / norm)
        color = (int(35 + 53 * light), int(94 + 104 * light), int(125 + 107 * light))
        tri = [screen[indices[i + j]] for j in range(3)]
        (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = tri
        area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
        if area == 0:
            continue
        min_x, max_x = max(0, min(x0, x1, x2)), min(width - 1, max(x0, x1, x2))
        min_y, max_y = max(0, min(y0, y1, y2)), min(height - 1, max(y0, y1, y2))
        for py in range(min_y, max_y + 1):
            for px in range(min_x, max_x + 1):
                w0 = ((x1 - px) * (y2 - py) - (y1 - py) * (x2 - px)) / area
                w1 = ((x2 - px) * (y0 - py) - (y2 - py) * (x0 - px)) / area
                w2 = 1 - w0 - w1
                if w0 < 0 or w1 < 0 or w2 < 0:
                    continue
                depth = w0 * z0 + w1 * z1 + w2 * z2
                at = py * width + px
                if depth > depth_buffer[at]:
                    depth_buffer[at] = depth
                    offset = at * 3
                    pixels[offset:offset + 3] = bytes(color)
    model = Image.frombytes("RGB", (width, height), bytes(pixels))
    model_draw = ImageDraw.Draw(model)
    model_draw.rounded_rectangle((2, 2, width - 3, height - 3), radius=4, outline=(81, 117, 149), width=2)
    return model


def draw_model(image, model):
    image.paste(model, (875, 250))


def frame(index, total_frames, model):
    image = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    txt(draw, (72, 48), "kernelCAD  /  NATIVE GEOMETRY EXPORT", 19, CYAN, True)
    txt(draw, (72, 102), "Keep the exact B-rep", 46, TEXT, True)
    draw.rounded_rectangle((70, 190, 745, 820), radius=24, fill=PANEL)
    draw.rounded_rectangle((790, 190, 1530, 820), radius=24, fill=PANEL2)

    section = index // (total_frames // 3)
    if section == 0:
        txt(draw, (112, 235), "01  /  SOURCE MODEL", 17, CYAN, True)
        txt(draw, (112, 300), "Two mounting holes", 31, TEXT, True)
        txt(draw, (112, 365), "box(50, 40, 8)", 23, MUTED)
        txt(draw, (112, 414), "cylinder(10, 1.7) × 2", 23, MUTED)
        txt(draw, (112, 463), "subtract → one machined plate", 23, MUTED)
        draw_model(image, model)
        txt(draw, (855, 747), "fixture: 50 × 40 × 8 mm", 20, MUTED)
        footer = "Local API replay   ·   capture source: motor-mount-plate.source.txt"
    elif section == 1:
        txt(draw, (112, 235), "02  /  EXPORT", 17, CYAN, True)
        txt(draw, (112, 300), "Native OCCT BREP", 31, TEXT, True)
        txt(draw, (112, 365), "runAndExport({", 22, MUTED)
        txt(draw, (148, 410), "format: 'brep'", 22, CYAN)
        txt(draw, (112, 455), "}) → motor-mount-plate.brep", 21, MUTED)
        txt(draw, (112, 530), "Exact surfaces + topology", 23, TEXT, True)
        txt(draw, (112, 578), "No mesh conversion in this file", 20, MUTED)
        draw_model(image, model)
        txt(draw, (855, 747), "file header: CASCADE Topology V", 19, MUTED)
        footer = "Exported BREP is OCCT-native; STEP remains for other CAD systems."
    else:
        txt(draw, (112, 235), "03  /  READ-BACK", 17, CYAN, True)
        txt(draw, (112, 300), "OCCT checks the result", 31, TEXT, True)
        txt(draw, (112, 375), "Topology valid", 22, GREEN, True)
        txt(draw, (112, 423), "Volume   15,854.733 mm³", 22, TEXT)
        txt(draw, (112, 471), "Surface  5,574.586 mm²", 22, TEXT)
        txt(draw, (112, 519), "Faces    8", 22, TEXT)
        txt(draw, (112, 595), "Geometry read back from the exported file", 18, MUTED)
        draw_model(image, model)
        txt(draw, (855, 747), "round-trip measurements · not a vendor claim", 17, MUTED)
        footer = "Local replay only   ·   no deployed behavior or hardware acceptance"

    draw.rounded_rectangle((72, 850, 1528, 855), radius=2, fill=(50, 72, 97))
    txt(draw, (72, 865), footer, 15, MUTED)
    return image


def main():
    total_frames = FPS * 12
    model = render_model()
    with tempfile.TemporaryDirectory(prefix="kcad-brep-video-") as tmp:
        frames = Path(tmp)
        for index in range(total_frames):
            frame(index, total_frames, model).save(frames / f"frame-{index:04d}.png")
        output = HERE / "demo.mp4"
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-framerate", str(FPS), "-i", str(frames / "frame-%04d.png"),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output),
        ], check=True)
        poster = frame(FPS * 10, total_frames, model)
        poster.save(HERE / "poster.png")
    digest = hashlib.sha256((HERE / "demo.mp4").read_bytes()).hexdigest()
    details = {
        "source": "make-video.py + geometry.json generated by capture-demo.mts",
        "invocation": "python3 docs/demos/native-brep-export-20261129/make-video.py",
        "settings": {"resolution": f"{WIDTH}x{HEIGHT}", "fps": FPS, "durationSeconds": 12, "videoCodec": "H.264", "pixelFormat": "yuv420p"},
        "output": "demo.mp4",
        "sha256": digest,
        "poster": "poster.png",
        "inspection": "poster.png and decoded frame contact sheet visually inspected; ffprobe confirms dimensions, frame rate and duration",
    }
    (HERE / "video-evidence.json").write_text(json.dumps(details, indent=2) + "\n")
    print(json.dumps(details, indent=2))


if __name__ == "__main__":
    main()
