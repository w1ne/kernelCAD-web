#!/usr/bin/env python3
"""Build the five-preview audit sheet and the before/after comparison."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
SAMPLES = [
    ('air-compressor', 'Air compressor', 'Receiver, belt drive, pump and gauge read as a package.'),
    ('axial-flow-fan', 'Axial flow fan', 'Duct, impeller, guard rim and base read as a fan.'),
    ('belt-conveyor', 'Belt conveyor', 'Rubber belt, rollers, frame and yellow guide lips read as a conveyor.'),
    ('cyclone-separator', 'Cyclone separator', 'Cone, barrel, inlet and support legs read as a cyclone.'),
    ('bulk-loading-spout', 'Bulk loading spout', 'Selected: the dust skirt was painted steel, not flexible rubber.'),
]
WIDTH, HEIGHT = 1280, 720


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def header(draw: ImageDraw.ImageDraw, title: str, eyebrow: str) -> None:
    draw.rectangle((0, 0, WIDTH, 96), fill='#263741')
    draw.rectangle((0, 96, WIDTH, 104), fill='#d9a744')
    draw.text((52, 26), 'kernelCAD  /  industrial plant', font=font(25, True), fill='#ffffff')
    draw.text((52, 128), eyebrow.upper(), font=font(17, True), fill='#7b632d')
    draw.text((52, 161), title, font=font(34, True), fill='#263741')


def audit_sheet() -> None:
    image = Image.new('RGB', (WIDTH, HEIGHT), '#f2f5f6')
    draw = ImageDraw.Draw(image)
    header(draw, 'Five rendered previews checked', 'Semantic and material audit · 30 November 2026')
    card_w, card_h = 236, 236
    positions = [(38 + column * 248, 244) for column in range(5)]
    for (asset, name, note), (x, y) in zip(SAMPLES, positions):
        preview = Image.open(ROOT / 'samples' / f'{asset}.png').convert('RGB')
        preview.thumbnail((card_w, card_h), Image.Resampling.LANCZOS)
        image.paste(preview, (x + (card_w - preview.width) // 2, y))
        draw.text((x, y + card_h + 12), name, font=font(17, True), fill='#263741')
        text_y = y + card_h + 38
        words = note.split()
        line = ''
        for word in words:
            candidate = f'{line} {word}'.strip()
            if draw.textlength(candidate, font=font(14)) > card_w:
                draw.text((x, text_y), line, font=font(14), fill='#4b5d66')
                text_y += 20
                line = word
            else:
                line = candidate
        if line:
            draw.text((x, text_y), line, font=font(14), fill='#4b5d66')
    draw.text((52, 620), 'Four previews needed no correction. The bulk-loading-spout dust skirt was the selected mismatch.', font=font(18), fill='#263741')
    image.save(ROOT / 'preview-review-five-assets.png')


def before_after() -> None:
    height = 860
    image = Image.new('RGB', (WIDTH, height), '#f2f5f6')
    draw = ImageDraw.Draw(image)
    header(draw, 'Dust skirt: painted steel to flexible rubber', 'Before and after · default render')
    for index, (folder, label, note) in enumerate([
        ('before', 'Before', 'Solid yellow cylinder on the safety-paint control; the tube stopped above it.'),
        ('after', 'After', 'Hollow black rubber cuff, steel clamp band, and the tube reaches the skirt.'),
    ]):
        x = 52 + index * 604
        preview = Image.open(ROOT / folder / 'bulk-loading-spout.png').convert('RGB')
        preview.thumbnail((560, 560), Image.Resampling.LANCZOS)
        image.paste(preview, (x, 230))
        draw.text((x, 202), label, font=font(22, True), fill='#7b632d' if index == 0 else '#2f6b4f')
        words = note.split()
        line = ''
        text_y = 806
        for word in words:
            candidate = f'{line} {word}'.strip()
            if draw.textlength(candidate, font=font(15)) > 560:
                draw.text((x, text_y), line, font=font(15), fill='#4b5d66')
                text_y += 20
                line = word
            else:
                line = candidate
        if line:
            draw.text((x, text_y), line, font=font(15), fill='#4b5d66')
    image.save(ROOT / 'before-after.png')


if __name__ == '__main__':
    audit_sheet()
    before_after()
    print('wrote preview-review-five-assets.png and before-after.png')
