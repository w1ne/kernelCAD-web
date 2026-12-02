#!/usr/bin/env python3
"""Build a short local review video from retained catalog evidence."""

from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parent
WIDTH, HEIGHT = 1280, 720
BG = (246, 248, 250)
INK = (27, 42, 54)
MUTED = (87, 105, 119)
ACCENT = (191, 119, 20)
OK = (43, 125, 86)
TARGET = "crossing-warning-light"
FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BOLD_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_BOLD_PATH if bold else FONT_PATH, size)


def slide(title: str, subtitle: str) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(image)
    draw.text((64, 42), title, fill=INK, font=font(34, True))
    draw.text((66, 91), subtitle, fill=MUTED, font=font(18))
    draw.line((64, 132, WIDTH - 64, 132), fill=(215, 222, 227), width=2)
    return image, draw


def contain(image_path: Path, size: tuple[int, int]) -> Image.Image:
    source = Image.open(image_path).convert("RGB")
    return ImageOps.contain(source, size, Image.Resampling.LANCZOS)


def make_sample_sheet() -> Path:
    image, draw = slide("Six rendered previews", "crossing-warning-light (best next fix, 2026-12-01) and five not-yet-ledgered railway and apiary assets")
    ids = ["crossing-warning-light", "level-crossing", "rail-sleeper", "langstroth-hive", "honey-extractor", "bee-smoker"]
    positions = [(64 + col * 388, 150 + row * 245) for row in range(2) for col in range(3)]
    for asset_id, (x, y) in zip(ids, positions, strict=True):
        card = (x, y, x + 372, y + 228)
        outline = ACCENT if asset_id == TARGET else (218, 225, 230)
        draw.rounded_rectangle(card, radius=14, fill="white", outline=outline, width=4 if asset_id == TARGET else 2)
        rendered = contain(ROOT / ("before" if asset_id == TARGET else "samples") / f"{asset_id}.png", (250, 190))
        image.paste(rendered, (x + (372 - rendered.width) // 2, y + 4))
        draw.text((x + 12, y + 198), asset_id, fill=INK, font=font(15, True))
    draw.text((64, 660), "Rebuilt: crossing-warning-light (before preview shown). Best next fix: rail-sleeper (square slab, not a sleeper).", fill=INK, font=font(17))
    output = ROOT / "video-inputs" / "slide-01-preview-audit.png"
    image.save(output)
    image.save(ROOT / "preview-review-six-assets.png")
    return output


def make_before_after() -> Path:
    image, draw = slide("Before and after", "Default preview before / after: overlapping red + amber lamps -> twin red lamps apart, amber below, one hood each")
    before = contain(ROOT / "before" / f"{TARGET}.png", (470, 470))
    after = contain(ROOT / "after" / f"{TARGET}.png", (470, 470))
    for label, rendered, x in [("BEFORE", before, 80), ("AFTER", after, 730)]:
        draw.rounded_rectangle((x - 12, 157, x + 482, 685), radius=14, fill="white", outline=(218, 225, 230), width=2)
        draw.text((x + 8, 171), label, fill=ACCENT if label == "BEFORE" else OK, font=font(20, True))
        image.paste(rendered, (x, 204))
    output = ROOT / "video-inputs" / "slide-02-before-after.png"
    image.save(output)
    return output


def make_inspection() -> Path:
    image, draw = slide("Inspection views", "kernelcad render inspect · front and right views: merged lamps and hood bar before; separate hooded lamps after")
    for label, folder, x in [("BEFORE", "before", 80), ("AFTER", "after", 730)]:
        pair = Image.new("RGB", (2048, 1024), (142, 142, 142))
        pair.paste(Image.open(ROOT / "inspect" / folder / "channels" / "rgb" / "front.png").convert("RGB"), (0, 0))
        pair.paste(Image.open(ROOT / "inspect" / folder / "channels" / "rgb" / "right.png").convert("RGB"), (1024, 0))
        rendered = ImageOps.contain(pair, (470, 470), Image.Resampling.LANCZOS)
        draw.rounded_rectangle((x - 12, 157, x + 482, 685), radius=14, fill="white", outline=(218, 225, 230), width=2)
        draw.text((x + 8, 171), label, fill=ACCENT if label == "BEFORE" else OK, font=font(20, True))
        image.paste(rendered, (x, 300))
    output = ROOT / "video-inputs" / "slide-03-inspection.png"
    image.save(output)
    return output


def make_part_map() -> Path:
    image, draw = slide("What changed", "Same scale and material controls and presets; backboard paint control added")
    before = [
        "red + amber lamps on 110 mm centres overlap (99 442 mm3)",
        "lamps overhang the 230 mm backplate",
        "two hoods merge into one bar over both lamps",
        "post runs through the backplate (260 174 mm3)",
        "12 BREP interferences (kernelcad interference)",
        "8 parts, 224 triangles",
    ]
    after = [
        "two red lamps 190 mm apart on one line (wig-wag pair)",
        "steady amber lamp centred below the red pair",
        "one visor hood per lens; black board, high-vis border",
        "two clamp brackets on the post; junction box on the back",
        "no interferences (14 parts, 17 comparisons)",
        "14 parts, 1666 triangles (budget 1800)",
    ]
    draw.text((74, 180), "BEFORE", fill=ACCENT, font=font(20, True))
    for i, line in enumerate(before):
        draw.text((74, 226 + i * 50), "- " + line, fill=INK, font=font(18))
    draw.text((690, 180), "AFTER", fill=OK, font=font(20, True))
    for i, line in enumerate(after):
        draw.text((690, 226 + i * 50), "- " + line, fill=INK, font=font(18))
    draw.text((74, 610), "Noted, not corrected: rail-sleeper is a 300 x 250 mm slab with seats 168 mm apart, not a long sleeper;", fill=MUTED, font=font(16))
    draw.text((74, 634), "level-crossing rails sink through the road; hive, extractor and smoker read correctly but have buried parts.", fill=MUTED, font=font(16))
    output = ROOT / "video-inputs" / "slide-04-part-map.png"
    image.save(output)
    return output


def make_verification() -> Path:
    image, draw = slide("Local verification", "Software preview and exported-GLB geometry regression")
    checks = [
        ("Regression", "1 focused GLB test passes; it fails on the baseline source (red lenses overlap: gap -34 mm)"),
        ("Geometry", "1666 triangles in an 1800 budget · kernelcad interference: none"),
        ("Catalog", "Preview re-rendered · generated index row refreshed"),
        ("Scope", "No deployment; stylised kit scale, not sized to a signal standard"),
    ]
    for i, (heading, body) in enumerate(checks):
        y = 174 + i * 112
        draw.rounded_rectangle((78, y, WIDTH - 78, y + 82), radius=12, fill="white", outline=(218, 225, 230), width=2)
        draw.ellipse((102, y + 25, 132, y + 55), fill=(43, 125, 86) if i < 3 else ACCENT)
        draw.text((158, y + 12), heading, fill=INK, font=font(20, True))
        draw.text((346, y + 18), body, fill=MUTED, font=font(17))
    draw.text((80, 650), "Branch not deployed. Results describe local source and software-rendered evidence only.", fill=INK, font=font(18, True))
    output = ROOT / "video-inputs" / "slide-05-verification.png"
    image.save(output)
    return output


def main() -> None:
    slides = [make_sample_sheet(), make_before_after(), make_inspection(), make_part_map(), make_verification()]
    concat_file = ROOT / "video-inputs" / "ffmpeg-concat.txt"
    lines = []
    for path in slides:
        lines.extend([f"file '{path.name}'", "duration 4"])
    lines.append(f"file '{slides[-1].name}'")
    concat_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
    output = ROOT / "review-demo.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_file),
            "-vf", "fps=24,format=yuv420p", "-c:v", "libx264", "-preset", "medium",
            "-crf", "20", "-movflags", "+faststart", str(output),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    print(f"wrote {output}")


if __name__ == "__main__":
    main()
