#!/usr/bin/env python3
"""Build a short local review clip from the audited previews and source change."""

from pathlib import Path
import subprocess
import textwrap

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
FRAMES = ROOT / 'video-review' / 'frames'
OUTPUT = ROOT / 'bulk-loading-spout-dust-skirt-material-review.mp4'
WIDTH, HEIGHT = 1280, 720


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def frame(title: str, eyebrow: str, caption: str, image_path: Path | None = None) -> Image.Image:
    image = Image.new('RGB', (WIDTH, HEIGHT), '#f2f5f6')
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, WIDTH, 96), fill='#263741')
    draw.rectangle((0, 96, WIDTH, 104), fill='#d9a744')
    draw.text((52, 26), 'kernelCAD  /  industrial plant', font=font(25, True), fill='#ffffff')
    draw.text((52, 130), eyebrow.upper(), font=font(17, True), fill='#7b632d')
    draw.text((52, 164), title, font=font(36, True), fill='#263741')

    if image_path is not None:
        preview = Image.open(image_path).convert('RGB')
        preview.thumbnail((560, 490), Image.Resampling.LANCZOS)
        x = 40 + (560 - preview.width) // 2
        y = 226 + (490 - preview.height) // 2
        image.paste(preview, (x, y))
        text_x, text_y = 650, 255
        for paragraph in caption.split('\n'):
            for line in textwrap.wrap(paragraph, width=37) or ['']:
                draw.text((text_x, text_y), line, font=font(24), fill='#263741')
                text_y += 37
            text_y += 10
    else:
        text_y = 255
        for paragraph in caption.split('\n'):
            for line in textwrap.wrap(paragraph, width=72) or ['']:
                draw.text((72, text_y), line, font=font(27), fill='#263741')
                text_y += 43
            text_y += 12

    draw.rectangle((0, HEIGHT - 66, WIDTH, HEIGHT), fill='#263741')
    draw.text(
        (52, HEIGHT - 47),
        'Local preview + GLB regression only. No simulation, deployment, or hardware acceptance claimed.',
        font=font(17),
        fill='#ffffff',
    )
    return image


def main() -> None:
    FRAMES.mkdir(parents=True, exist_ok=True)
    content = [
        frame(
            'Bulk loading spout',
            'Material review · 30 November 2026',
            'Five industrial-plant previews were inspected.\n\nThe selected defect: the dust skirt used the painted-steel safety colour and read as a solid yellow puck.',
        ),
        frame(
            'Five previews checked',
            'Audit sheet',
            'Air compressor, axial flow fan, belt conveyor and cyclone separator needed no correction. The bulk loading spout dust skirt was the one material mismatch.',
        ),
        frame(
            'Before · default render',
            'Dust skirt on safety paint',
            'The skirt was a solid cylinder on the safety-paint control. The telescoping tube ended above it, leaving a visible gap between outlet and skirt.',
            ROOT / 'before' / 'bulk-loading-spout.png',
        ),
        frame(
            'After · default render',
            'Flexible rubber cuff on the outlet',
            'The skirt now has its own dustSkirt rubber control, a hollow flared profile and a steel clamp band. The tube extends down to meet the skirt.',
            ROOT / 'after' / 'bulk-loading-spout.png',
        ),
        frame(
            'Verification',
            'Local source and preview checks',
            'Exported-GLB regression: 1 passed. Industrial-plant ESLint: clean. Preview regenerated and catalog index rebuilt from source and preview.\n\nNo asset ID or catalog count changed.',
        ),
    ]
    for index, card in enumerate(content):
        card.save(FRAMES / f'{index:02d}.png')
    # The audit sheet is already 1280x720; use it full-frame so its five
    # preview captions stay readable.
    Image.open(ROOT / 'preview-review-five-assets.png').convert('RGB').save(FRAMES / '01.png')
    subprocess.run(
        [
            'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error',
            '-framerate', '1/3', '-i', str(FRAMES / '%02d.png'),
            '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '22',
            '-movflags', '+faststart', str(OUTPUT),
        ],
        check=True,
    )
    print(f'created {OUTPUT}')


if __name__ == '__main__':
    main()
