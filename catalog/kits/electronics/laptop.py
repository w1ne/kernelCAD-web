from build123d import *
from math import hypot

meta(
    name='laptop',
    license='CC0-1.0',
    title='Laptop',
    description='Open laptop computer with a thin base, key rows, touchpad and a hinged bezelled screen lid at an adjustable angle. Knobs: screen size, lid angle, body, keys, bezel and screen colours.',
    tags=['laptop', 'notebook', 'computer', 'pc', 'screen', 'keyboard', 'portable', 'office'],
    kit='electronics',
    category='item',
    origin='base',
    compat=['indoor', 'office', 'desk', 'bedroom', 'study', 'cafe'],
    triangle_budget=160,
)

sizeIn = param('sizeIn', '15', choices=['13', '15', '17'], label='Screen (in)')
lidAngle = param('lidAngle', '110', choices=['90', '110', '130'], label='Lid angle (deg)')
body = param('body', '#b9bcc1', label='Body')
keys = param('keys', '#2a2b2f', label='Keys')
bezel = param('bezel', '#1b1c1f', label='Bezel')
screen = param('screen', '#2f6aa0', label='Screen')

presets({
    'black': { 'body': '#2c2d31', 'keys': '#151618', 'bezel': '#151618' },
    'rose': { 'body': '#d9b3a6', 'keys': '#f1ede8', 'bezel': '#2a2526', 'screen': '#7a5ea8' },
    'off': { 'screen': '#141619' },
})

# A wedge base and a lid rotated around its hinge, with the screen facing -Y.
diagonal = float(sizeIn) * 25.4
sw, sh = diagonal * 16 / hypot(16, 10), diagonal * 10 / hypot(16, 10)
width, depth, thickness = sw + 24, sh + 36, 16
yc = -12


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def top_at(y):
    return thickness - 5 + (y - yc + depth / 2) * 5 / depth


side = Plane.YZ * Polygon((-depth / 2, 0), (depth / 2, 0),
                          (depth / 2, thickness), (-depth / 2, thickness - 5), align=None)
emit_part('base', Pos(-width / 2, yc, 0) * extrude(side, amount=width), color=body)
key_width = width * 0.86
key_y = yc - depth / 2 + depth * 0.42
row = depth * 0.5 / 5
for r in range(5):
    y = key_y + r * row
    emit_part(f'keys-{r}', block(-key_width / 2, y, top_at(y) - 1,
                                 key_width / 2, y + row * 0.78, top_at(y + row) + 1.5), color=keys)
y = yc - depth / 2 + 12
emit_part('touchpad', block(-width * 0.18, y, top_at(y) - 1,
                            width * 0.18, y + depth * 0.28, top_at(y + depth * 0.28) + 0.8), color=keys)
height = sh + 30
hinge = Pos(0, yc + depth / 2 - 6, thickness - 2) * Rot(X=-(float(lidAngle) - 90))
emit_part('lid', hinge * block(-width / 2, -1, 0, width / 2, 6, height), color=body)
emit_part('bezel', hinge * block(-width / 2 + 2, -4, 2, width / 2 - 2, 0, height - 2), color=bezel)
emit_part('screen', hinge * block(-sw / 2, -6, 16, sw / 2, -3, 16 + sh), color=screen)
emit_part('hinge', block(-width * 0.35, yc + depth / 2 - 14, thickness - 6,
                         width * 0.35, yc + depth / 2 + 2, thickness + 6), color=bezel)
