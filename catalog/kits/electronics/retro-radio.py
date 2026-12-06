from build123d import *
from math import cos, pi, sin

meta(
    name='retro-radio',
    license='CC0-1.0',
    title='Retro valve radio',
    description='Vintage tabletop valve radio in a wooden cathedral-arch or wide chamfered cabinet with a cloth speaker grille, fret bars, tuning dial and knobs. Knobs: style, wood, grille cloth, dial and knob colours.',
    tags=['radio', 'valve radio', 'tube radio', 'wireless', 'vintage', 'retro', 'antique', 'cathedral radio'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'living-room', 'retro', 'kitchen', 'bedroom'],
    triangle_budget=280,
)

style = param('style', 'cathedral', choices=['cathedral', 'tabletop'], label='Style')
wood = param('wood', '#7a4524', label='Wood')
cloth = param('cloth', '#d9c79a', label='Grille cloth')
dial = param('dial', '#efdca6', label='Dial')
knobs = param('knobs', '#2e2119', label='Knobs')

presets({
    'bakelite': { 'wood': '#3a2418', 'cloth': '#b89a6a', 'knobs': '#1c1410' },
    'ivory': { 'wood': '#e8dcc0', 'cloth': '#9c4a3a', 'dial': '#f6eed8', 'knobs': '#7a5a3a' },
})

depth, fy = 200, -100


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def face(points, y, depth):
    return Pos(0, y, 0) * Rot(X=90) * extrude(Polygon(*points, align=None), amount=depth)


def disc(radius, sides, length, x, y, z):
    return Pos(x, y, z) * Rot(X=90) * extrude(RegularPolygon(radius, sides), amount=length)


def arch(half_width, bottom, spring, top):
    points = [(-half_width, bottom), (half_width, bottom)]
    for k in range(5):
        a = k * pi / 8
        points.append((half_width * cos(a) * (1 - 0.15 * sin(a)), spring + (top - spring) * sin(a)))
    for k in range(3, -1, -1):
        a = k * pi / 8
        points.append((-half_width * cos(a) * (1 - 0.15 * sin(a)), spring + (top - spring) * sin(a)))
    return points


if style == 'cathedral':
    width, spring, height = 330, 210, 420
    emit_part('plinth', block(-width / 2 - 12, fy - 10, 0, width / 2 + 12, depth / 2 + 6, 30), color=wood)
    emit_part('cabinet', face(arch(width / 2, 20, spring, height), depth / 2, depth), color=wood)
    emit_part('grille', face(arch(width / 2 - 42, 170, spring + 10, height - 50), fy + 1, 4), color=cloth)
    for i, bx in enumerate((-0.5, 0, 0.5)):
        x = bx * (width / 2 - 42)
        top = height - (52 if bx == 0 else 125)
        emit_part(f'fret-{i}', block(x - 7, fy - 8, 165, x + 7, fy + 1, top), color=wood)
    emit_part('dial', disc(34, 10, 8, 0, fy + 1, 100), color=dial)
    for x in (-105, 105):
        emit_part(f'knob-{x}', disc(20, 8, 16, x, fy - 2, 92), color=knobs)
    emit_part('knob-mid', disc(14, 8, 16, 0, fy - 2, 48), color=knobs)
else:
    width, height, corner = 460, 270, 45
    outline = [(-width / 2, 14), (width / 2, 14), (width / 2, height - corner),
               (width / 2 - corner, height), (-width / 2 + corner, height), (-width / 2, height - corner)]
    emit_part('cabinet', face(outline, depth / 2, depth), color=wood)
    for sx in (-1, 1):
        x = sx * (width / 2 - 50)
        emit_part(f'foot-{sx}', block(x - 30, fy + 20, 0, x + 30, depth / 2 - 20, 15), color=knobs)
    gx0, gx1 = -width / 2 + 35, 10
    emit_part('grille', block(gx0, fy - 3, 45, gx1, fy + 1, height - 45), color=cloth)
    for b in range(3):
        z = 45 + (b + 1) * (height - 90) / 4
        emit_part(f'fret-{b}', block(gx0 - 4, fy - 9, z - 6, gx1 + 4, fy + 1, z + 6), color=wood)
    emit_part('dial', block(40, fy - 3, height - 125, width / 2 - 35, fy + 1, height - 50), color=dial)
    emit_part('needle', block(110, fy - 5, height - 120, 115, fy - 1, height - 55), color=knobs)
    for x in (80, width / 2 - 75):
        emit_part(f'knob-{x}', disc(24, 8, 16, x, fy - 2, 75), color=knobs)
