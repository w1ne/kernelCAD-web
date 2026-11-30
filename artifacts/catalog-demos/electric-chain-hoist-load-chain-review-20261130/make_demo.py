#!/usr/bin/env python3
"""Build the stills used by the local electric chain-hoist review video."""

from pathlib import Path
from textwrap import wrap

from PIL import Image, ImageDraw, ImageFont


BUNDLE = Path(__file__).resolve().parent
SLIDES = BUNDLE / "slides"
WIDTH, HEIGHT = 720, 640
BACKGROUND = "#eef3f7"
NAVY = "#203848"
WHITE = "#ffffff"
GREEN = "#245a38"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def font(size: int, mono: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(MONO if mono else FONT, size)


def base(title: str):
    image = Image.new("RGB", (WIDTH, HEIGHT), BACKGROUND)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, WIDTH, 64), fill=NAVY)
    draw.text((18, 18), title, fill=WHITE, font=font(22))
    draw.rectangle((0, 576, WIDTH, 640), fill=NAVY)
    draw.text((18, 599), "Local source render · branch not deployed · no hardware acceptance", fill=WHITE, font=font(14))
    return image, draw


def put_preview(image: Image.Image, path: Path, caption: str):
    preview = Image.open(path).convert("RGB")
    preview.thumbnail((500, 455), Image.Resampling.LANCZOS)
    image.paste(preview, ((WIDTH - preview.width) // 2, 72))
    ImageDraw.Draw(image).text((18, 540), caption, fill=NAVY, font=font(16))
    return image


def audit_sheet():
    image, draw = base("INDUSTRIAL PLANT / FIVE-PREVIEW AUDIT")
    names = [
        "electrical-control-cabinet",
        "electric-chain-hoist",
        "centrifugal-chiller",
        "distillation-column",
        "flare-stack",
    ]
    positions = [(22, 78), (252, 78), (482, 78), (137, 326), (367, 326)]
    for name, (x, y) in zip(names, positions):
        preview = Image.open(BUNDLE / "samples" / f"{name}.png").convert("RGB")
        preview.thumbnail((212, 212), Image.Resampling.LANCZOS)
        image.paste(preview, (x + (212 - preview.width) // 2, y))
        draw.text((x, y + 216), name, fill=NAVY, font=font(12))
    return image


def source_card():
    image, draw = base("SOURCE CHANGE / DISTINCT LOAD-CHAIN MATERIAL")
    source = (BUNDLE / "after" / "electric-chain-hoist.kcad.ts").read_text(encoding="utf-8")
    snippets = [
        next(line.strip() for line in source.splitlines() if "const loadChain = param(" in line),
        next(line.strip() for line in source.splitlines() if "const chainLinkBlank = path().circle(" in line),
        next(line.strip() for line in source.splitlines() if "const loadHook = extrudePolygon(" in line),
    ]
    draw.text((26, 104), "Material and shape controls", fill=NAVY, font=font(24))
    for row, snippet in enumerate(snippets):
        y = 160 + row * 105
        for line, segment in enumerate(wrap(snippet, width=73, break_long_words=False, break_on_hyphens=False)):
            draw.text((30, y + line * 25), segment, fill=GREEN, font=font(14, mono=True))
    draw.text((28, 478), "Weathered and high-visibility presets include the chain finish.", fill=NAVY, font=font(16))
    return image


def checks_card():
    image, draw = base("LOCAL CHECKS / CATALOG PREVIEW")
    draw.text((28, 102), "Source-driven render and verification", fill=NAVY, font=font(23))
    lines = [
        line for line in (BUNDLE / "verification" / "demo-verification-summary.txt")
        .read_text(encoding="utf-8").splitlines() if line
    ][1:7]
    y = 158
    for line in lines:
        for segment in wrap(line, width=84, break_long_words=False, break_on_hyphens=False):
            draw.text((30, y), segment, fill=GREEN, font=font(13))
            y += 22
        y += 5
    draw.text((28, 520), "Rendered catalog prop; no lift rating or performance is implied.", fill=NAVY, font=font(14))
    return image


def main():
    SLIDES.mkdir(parents=True, exist_ok=True)
    audit_sheet().save(SLIDES / "01-five-preview-audit.png")
    before, _ = base("BEFORE / SMOOTH ROD AND SQUARE HOOK")
    put_preview(before, BUNDLE / "before" / "electric-chain-hoist.png", "Load was a smooth cylinder in the housing's gray finish.").save(SLIDES / "02-before.png")
    source_card().save(SLIDES / "03-source-change.png")
    after, _ = base("AFTER / LINKED CHAIN AND OPEN HOOK")
    put_preview(after, BUNDLE / "after" / "electric-chain-hoist.png", "Six linked rings form a continuous chain; the load hook has an open throat.").save(SLIDES / "04-after.png")
    checks_card().save(SLIDES / "05-verification.png")


if __name__ == "__main__":
    main()
