#!/usr/bin/env python3
"""Build a short local before/after clip from the actual forklift renders."""

from pathlib import Path
import subprocess
import textwrap

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
FRAMES = ROOT / 'video-review' / 'frames'
OUTPUT = ROOT / 'forklift-seat-vinyl-material-review.mp4'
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
            'Forklift truck',
            'Material review · 29 November 2026',
            'The counterbalance forklift keeps its existing silhouette and 3,388-triangle render.\n\nThis review separates the seat upholstery from the tyre rubber control.',
        ),
        frame(
            'Before · default render',
            'Original material assignment',
            'The cushion and seat back used the same rubber control as the tyres and floor plate. The model exposed no separate seat upholstery color.',
            ROOT / 'before' / 'forklift-truck.png',
        ),
        frame(
            'After · default render',
            'Seat upholstery has its own control',
            'Dark vinyl now distinguishes the seat from black tyres. Silver rims and the LPG bottle retain their metal tone. Four material controls remain: body paint, frame steel, rubber and seat vinyl.',
            ROOT / 'after' / 'forklift-truck.png',
        ),
        frame(
            'Verification',
            'Local source and preview checks',
            'GLB material regression: 1 passed. Industrial-plant ESLint: clean. Preview regenerated; catalog index rebuilt from source and preview.\n\nNo geometry or asset count changed.',
        ),
    ]
    for index, card in enumerate(content):
        card.save(FRAMES / f'{index:02d}.png')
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
