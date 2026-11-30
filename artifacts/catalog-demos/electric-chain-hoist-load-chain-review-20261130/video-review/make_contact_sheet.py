#!/usr/bin/env python3
"""Compose the five inspected frames from the local review MP4."""

from pathlib import Path

from PIL import Image


HERE = Path(__file__).resolve().parent
SHEET = Image.new("RGB", (1080, 640), "#203848")

for index in range(5):
    frame = Image.open(HERE / "frames" / f"frame-{index + 1:02d}.png").convert("RGB")
    frame.thumbnail((360, 320), Image.Resampling.LANCZOS)
    x = (index % 3) * 360 + (360 - frame.width) // 2
    y = (index // 3) * 320 + (320 - frame.height) // 2
    SHEET.paste(frame, (x, y))

SHEET.save(HERE / "contact-sheet.png")
