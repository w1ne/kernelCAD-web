from build123d import *

meta(
    name='boombox',
    license='CC0-1.0',
    title='Boombox',
    description='Retro portable stereo boombox with two round speakers, a single or twin cassette deck, tuning strip, top buttons and a carry handle. Knobs: deck, body, speaker, trim and deck colours.',
    tags=['boombox', 'ghetto blaster', 'stereo', 'cassette player', 'radio', 'speakers', 'retro', 'music'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'outdoor', 'retro', 'bedroom', 'street', 'living-room'],
    triangle_budget=480,
)

decks = param('decks', 'twin', choices=['single', 'twin'], label='Cassette decks')
body = param('body', '#2c2e32', label='Body')
speaker = param('speaker', '#17181a', label='Speakers')
trim = param('trim', '#b8bcc2', label='Trim')
deck = param('deck', '#50555c', label='Deck')

presets({
    'silver': { 'body': '#b9bdc2', 'trim': '#2c2e31', 'speaker': '#2a2b2e', 'deck': '#8a8f96' },
    'red': { 'body': '#b4302a', 'trim': '#e6e6e2', 'deck': '#3a3c40' },
})

# Side-profile cabinet, twin front-facing speakers and cassette deck(s).
twin = decks == 'twin'
radius = 92
center_width = 300 if twin else 150
width, depth, height = 4 * radius + center_width + 70, 150, 280
fy = -depth / 2


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def disc(r, n, length, x, y, z):
    return Pos(x, y, z) * Rot(X=90) * extrude(RegularPolygon(r, n), amount=length)


side = Plane.YZ * Polygon((fy, 12), (depth / 2, 12), (depth / 2, height),
                          (fy + 30, height), (fy, height - 30), align=None)
emit_part('body', Pos(-width / 2, 0, 0) * extrude(side, amount=width), color=body)
for sx in (-1, 1):
    x = sx * (width / 2 - 70)
    emit_part(f'foot-{sx}', block(x - 45, fy + 15, 0, x + 45, depth / 2 - 15, 13), color=speaker)
z = 12 + (height - 30 - 12) / 2 - 8
for sx in (-1, 1):
    x = sx * (width / 2 - radius - 25)
    emit_part(f'ring-{sx}', disc(radius, 10, 6, x, fy + 1, z), color=trim)
    profile = loft([RegularPolygon(radius - 10, 10), Plane.XY.offset(22) * RegularPolygon(radius * 0.3, 10)], ruled=True)
    emit_part(f'cone-{sx}', Pos(x, fy - 4, z) * Rot(X=90) * profile, color=speaker)
    emit_part(f'cap-{sx}', disc(radius * 0.2, 6, 8, x, fy - 20, z), color=trim)
count = 2 if twin else 1
deck_width = (center_width - 20 * (count + 1)) / count
for d in range(count):
    x = -center_width / 2 + 20 + d * (deck_width + 20)
    emit_part(f'deck-{d}', block(x, fy - 4, 40, x + deck_width, fy + 1, 160), color=deck)
    emit_part(f'window-{d}', block(x + deck_width * 0.2, fy - 7, 90, x + deck_width * 0.8, fy - 3, 130), color=speaker)
emit_part('tuner', block(-center_width / 2 + 10, fy - 4, 180, center_width / 2 - 10, fy + 1, 220), color=trim)
emit_part('needle', block(-10, fy - 7, 184, -4, fy - 3, 216), color=speaker)
count = 8 if twin else 5
for k in range(count):
    x = -center_width / 2 + 20 + (center_width - 40) * (k + 0.5) / count
    half = (center_width - 40) / count / 2 - 3
    emit_part(f'button-{k}', block(x - half, fy + 34, height - 1, x + half, fy + 70, height + 10), color=trim)
hx = width / 2 - 60
for sx in (-1, 1):
    emit_part(f'post-{sx}', block(sx * hx - 16, 10, height - 1, sx * hx + 16, 40, height + 70), color=trim)
emit_part('handle', block(-hx - 16, 8, height + 60, hx + 16, 42, height + 88), color=trim)
