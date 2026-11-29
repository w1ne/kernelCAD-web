#!/usr/bin/env python3
"""Create a short local audit-to-preview demo from retained evidence."""

import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[3]
BUNDLE = Path(__file__).resolve().parent
WIDTH, HEIGHT = 1280, 720
BG, PANEL, TEXT, MUTED, TEAL, ORANGE = "#101923", "#1d2935", "#eef3f5", "#a6b6c0", "#61c6bf", "#e88b49"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FRAME_DIR = BUNDLE / "frames"
OUT = BUNDLE / "industrial-plant-horizontal-pressure-vessel-gauge-material-review.mp4"
AUDIT = [
    ("air-compressor", "AIR COMPRESSOR"),
    ("bridge-crane", "BRIDGE CRANE"),
    ("evaporative-cooling-tower", "COOLING TOWER"),
    ("industrial-transformer", "TRANSFORMER"),
    ("horizontal-pressure-vessel", "PRESSURE VESSEL"),
]


def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)


def canvas():
    return Image.new("RGB", (WIDTH, HEIGHT), BG)


def footer(draw):
    draw.line((54, 678, WIDTH - 54, 678), fill="#35434e", width=1)
    draw.text((54, 688), "Local source and software render · deployment checked separately · no pressure or hardware acceptance claimed", fill=MUTED, font=font(11))


def header(draw, section, title, detail):
    draw.text((54, 26), section.upper(), fill=TEAL, font=font(15, True))
    draw.text((54, 54), title, fill=TEXT, font=font(30, True))
    draw.text((54, 97), detail, fill=MUTED, font=font(14))


def paste_fit(target, path, rect, max_size):
    image = Image.open(path).convert("RGB")
    image.thumbnail(max_size, Image.Resampling.LANCZOS)
    x = rect[0] + (rect[2] - rect[0] - image.width) // 2
    y = rect[1] + (rect[3] - rect[1] - image.height) // 2
    target.paste(image, (x, y))


def title_frame():
    image = canvas()
    draw = ImageDraw.Draw(image)
    draw.text((68, 42), "kernelCAD  /  INDUSTRIAL-PLANT PREVIEW AUDIT", fill=TEAL, font=font(17, True))
    draw.text((68, 101), "HORIZONTAL PRESSURE VESSEL", fill=TEXT, font=font(38, True))
    draw.text((70, 162), "A five-preview review selected one gauge material and placement mismatch.", fill=MUTED, font=font(18))
    draw.rounded_rectangle((68, 240, 1212, 574), radius=18, fill=PANEL, outline="#344651", width=1)
    paste_fit(image, BUNDLE / "after/horizontal-pressure-vessel.png", (90, 254, 500, 560), (390, 300))
    notes = [
        ("ASSET", "existing catalog ID retained"),
        ("CHANGE", "mounted gauge with distinct case, dial and glass rim"),
        ("CONTROLS", "vessel steel · safety paint · gauge case · gauge glass"),
    ]
    for index, (label, value) in enumerate(notes):
        y = 286 + index * 82
        draw.text((530, y), label, fill=TEAL, font=font(14, True))
        draw.text((698, y), value, fill=TEXT, font=font(15))
    draw.text((70, 614), "One in-place asset correction · no catalog count increase", fill=ORANGE, font=font(17, True))
    footer(draw)
    return image


def audit_frame():
    image = canvas()
    draw = ImageDraw.Draw(image)
    header(draw, "01 / audit", "One mismatch selected from five previews", "The four other industrial items remain unchanged.")
    draw.rounded_rectangle((54, 138, 1226, 620), radius=16, fill=PANEL, outline="#344651", width=1)
    tile_w, x0 = 210, 70
    for index, (asset, label) in enumerate(AUDIT):
        x = x0 + index * 230
        draw.text((x, 158), label, fill=ORANGE if index == 4 else TEAL, font=font(10, True))
        paste_fit(image, BUNDLE / f"preview-review/{asset}.png", (x, 184, x + tile_w, 452), (tile_w, 264))
    draw.text((82, 488), "SELECTED", fill=ORANGE, font=font(13, True))
    draw.text((232, 488), "Gauge glass color covered the whole gauge body", fill=TEXT, font=font(14))
    draw.text((82, 536), "OTHER FOUR", fill=TEAL, font=font(13, True))
    draw.text((232, 536), "Compressor · crane · cooling tower · transformer", fill=TEXT, font=font(14))
    footer(draw)
    return image


def compare_frame():
    image = canvas()
    draw = ImageDraw.Draw(image)
    header(draw, "02 / finding", "The old gauge sat inside the vessel shell", "Before image retained from origin/develop; after image rendered from revised source.")
    draw.rounded_rectangle((54, 138, 1226, 620), radius=16, fill=PANEL, outline="#344651", width=1)
    draw.text((118, 160), "BEFORE", fill=ORANGE, font=font(15, True))
    draw.text((696, 160), "AFTER · LOCAL", fill=TEAL, font=font(15, True))
    paste_fit(image, BUNDLE / "before/horizontal-pressure-vessel.png", (78, 186, 614, 550), (520, 350))
    paste_fit(image, BUNDLE / "after/horizontal-pressure-vessel.png", (648, 186, 1196, 550), (530, 350))
    draw.text((100, 566), "Turquoise shard on shell", fill=MUTED, font=font(13))
    draw.text((668, 566), "External case and dial on steel stem", fill=MUTED, font=font(13))
    footer(draw)
    return image


def result_frame():
    image = canvas()
    draw = ImageDraw.Draw(image)
    header(draw, "03 / modeled result", "The gauge now reads as a mounted instrument", "Steel connection and case; separate dial, glass rim and pointer.")
    draw.rounded_rectangle((54, 138, 1226, 620), radius=16, fill=PANEL, outline="#344651", width=1)
    paste_fit(image, BUNDLE / "after/horizontal-pressure-vessel.png", (72, 156, 650, 596), (560, 420))
    labels = [
        ("gaugeCase", "#68747a", "case and hub"),
        ("fixed dial", "#f2f1ea", "light face"),
        ("gaugeGlass", "#91c6c8", "rim only"),
        ("steel", "#607986", "mounting stem"),
    ]
    y = 184
    for name, color, role in labels:
        draw.rounded_rectangle((680, y, 726, y + 30), radius=5, fill=color, outline="#71808a")
        draw.text((744, y + 1), name, fill=TEXT, font=font(14, True))
        draw.text((920, y + 2), role, fill=MUTED, font=font(13))
        y += 58
    draw.text((680, 442), "PRESETS", fill=TEAL, font=font(13, True))
    draw.rounded_rectangle((680, 472, 876, 516), radius=9, fill="#263742", outline="#52636d")
    draw.rounded_rectangle((896, 472, 1158, 516), radius=9, fill="#263742", outline="#52636d")
    draw.text((700, 484), "weathered", fill=TEXT, font=font(14, True))
    draw.text((923, 484), "highVisibility", fill=TEXT, font=font(14, True))
    draw.text((680, 554), "742 triangles / 1,400 budget", fill=ORANGE, font=font(15, True))
    footer(draw)
    return image


def verification_frame():
    image = canvas()
    draw = ImageDraw.Draw(image)
    report = json.loads((BUNDLE / "verification/verification.json").read_text(encoding="utf-8"))
    header(draw, "04 / verification", "Evidence retained with the correction", "Results cover the checked-in local source and generated catalog data.")
    draw.rounded_rectangle((54, 138, 1226, 610), radius=16, fill=PANEL, outline="#344651", width=1)
    rows = [
        ("Focused regression", "PASS · 1/1"),
        ("Catalog integration", "PARTIAL · 389/391; 2 preview checks blocked on Chrome/CDP"),
        ("Kit ESLint", "PASS"),
        ("Asset quality gate", "PASS for target · overall 2396/2402, six unchanged thin assets"),
        ("Generated index", "PASS · 742/1400 triangles; source hash matches"),
        ("Public page", "NOT DEPLOYED · live page still has the old preview"),
    ]
    y = 174
    for label, value in rows:
        draw.text((86, y), label, fill=TEAL, font=font(14, True))
        draw.text((412, y), value, fill=TEXT, font=font(14))
        y += 49
    draw.text((86, 494), "This demo shows a local software render. It does not show pressure analysis, simulation, or hardware acceptance.", fill=MUTED, font=font(12))
    footer(draw)
    return image


def main():
    report = json.loads((BUNDLE / "verification/verification.json").read_text(encoding="utf-8"))
    if not report.get("targetChecksPass"):
        raise SystemExit("required local checks are incomplete; refusing to make completion demo")
    FRAME_DIR.mkdir(parents=True, exist_ok=True)
    frames = [title_frame(), audit_frame(), compare_frame(), result_frame(), verification_frame()]
    for index, frame in enumerate(frames, 1):
        frame.save(FRAME_DIR / f"frame-{index:02d}.png", optimize=True)
    frames[0].save(BUNDLE / "poster.png", optimize=True)
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-framerate", "1/3",
        "-i", str(FRAME_DIR / "frame-%02d.png"), "-c:v", "libx264", "-r", "24",
        "-pix_fmt", "yuv420p", "-crf", "24", "-movflags", "+faststart", str(OUT),
    ], check=True)
    settings = {
        "workflow": "five-preview audit -> in-place source correction -> software preview -> regenerated index -> local checks",
        "video": str(OUT.relative_to(ROOT)),
        "canvas": {"width": WIDTH, "height": HEIGHT},
        "frames": len(frames),
        "durationSeconds": len(frames) * 3,
        "ffmpeg": "ffmpeg -framerate 1/3 -c:v libx264 -r 24 -pix_fmt yuv420p -crf 24 -movflags +faststart",
        "invocation": "python3 artifacts/catalog-demos/industrial-plant-horizontal-pressure-vessel-gauge-material-review-20261129/capture_demo.py",
        "previewInvocation": "npx tsx scripts/renderCatalogPreviews.ts horizontal-pressure-vessel",
        "indexInvocation": "npx tsx scripts/buildAssetCatalog.ts",
        "inspectionInvocation": "python3 artifacts/catalog-demos/industrial-plant-horizontal-pressure-vessel-gauge-material-review-20261129/inspect_video.py",
        "inspection": "video-review/inspection.json and video-review/contact-sheet.png",
        "provenance": "Local kernelCAD source and local software-rendered preview. Public-page deployment was checked separately. No pressure simulation, engineering qualification, or hardware acceptance is shown.",
    }
    (BUNDLE / "demo-settings.json").write_text(json.dumps(settings, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT} ({len(frames) * 3}s)")


if __name__ == "__main__":
    main()
