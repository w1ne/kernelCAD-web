from build123d import *
from math import floor

meta(
    name='keyboard',
    license='CC0-1.0',
    title='Keyboard',
    description='Desktop computer keyboard with a sloped ABS shell, separated PBT keycaps, printed legends, accent keys, and optional navigation cluster and number pad. Knobs: layout, caseABS, keycapPBT, accentPBT and legendInk; retro, white and gamer presets.',
    tags=['keyboard', 'computer keyboard', 'keys', 'typing', 'computer', 'pc', 'peripheral', 'desk'],
    kit='electronics',
    category='item',
    origin='base',
    compat=['indoor', 'office', 'desk', 'bedroom', 'study'],
    triangle_budget=2000,
)

layout = param('layout', 'tenkeyless', choices=['compact', 'tenkeyless', 'full'], label='Layout')
caseABS = param('caseABS', '#1f2023', label='ABS case')
keycapPBT = param('keycapPBT', '#5d616a', label='PBT keycaps')
accentPBT = param('accentPBT', '#d0533e', label='Accent PBT keycaps')
legendInk = param('legendInk', '#d9d7ce', label='Printed legend ink')

presets({
    'retro': { 'caseABS': '#9e8766', 'keycapPBT': '#f1e4c5', 'accentPBT': '#c66b3c', 'legendInk': '#514536' },
    'white': { 'caseABS': '#bfc5c7', 'keycapPBT': '#eff1ef', 'accentPBT': '#6d94bf', 'legendInk': '#535e67' },
    'gamer': { 'caseABS': '#141416', 'keycapPBT': '#26272b', 'accentPBT': '#38e07b', 'legendInk': '#b7ffc9' },
})

# 19.05 mm pitch, sloped case and separated keycaps; typing edge faces -Y.
u, gap = 19.05, 4
has_fn = layout != 'compact'
has_nav = layout != 'compact'
has_pad = layout == 'full'
rows = 6.5 if has_fn else 5
key_width = 15 * u + (3.25 * u if has_nav else 0) + (4.25 * u if has_pad else 0)
margin = 13
width, depth = key_width + 2 * margin, rows * u + 2 * margin
x0, y0 = -key_width / 2, -depth / 2 + margin
front_height, rear_height = 17, 27


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def top_at(y):
    return front_height + (y + depth / 2) * (rear_height - front_height) / depth


side = Plane.YZ * Polygon((-depth / 2, 0), (depth / 2, 0), (depth / 2, rear_height),
                          (-depth / 2 + 6, front_height), (-depth / 2, front_height - 5), align=None)
emit_part('case', Pos(-width / 2, 0, 0) * extrude(side, amount=width), color=caseABS)
index = 0


def put(column, row, span, colour, key_depth=1, merged=False):
    global index
    ya = y0 + (row + 0.5 if row >= 5 else row) * u + gap / 2
    yb = ya + key_depth * u - gap
    z = top_at(yb)
    count = 1 if merged else max(1, floor(span + 0.5))
    pitch, cap_width = span * u / count, span * u / count - gap
    for j in range(count):
        x = x0 + column * u + j * pitch + (pitch - cap_width) / 2
        key_index = index
        index += 1
        emit_part(f'keycap-{key_index}', block(x, ya, z - 3, x + cap_width, yb, z + 6), color=colour)
        if not merged and key_index % 5 == 1:
            mark_width = min(5, cap_width * 0.38)
            mx = x + (cap_width - mark_width) / 2
            my = ya + (yb - ya) * 0.62
            emit_part(f'legend-{key_index}', block(mx, my, z + 6.1, mx + mark_width, my + 1.25, z + 6.9), color=legendInk)


put(0, 0, 3.75, keycapPBT); put(3.75, 0, 6.25, accentPBT, merged=True); put(10, 0, 5, keycapPBT)
put(0, 1, 2.25, keycapPBT); put(2.25, 1, 10, keycapPBT); put(12.25, 1, 2.75, keycapPBT)
put(0, 2, 1.75, keycapPBT); put(1.75, 2, 11, keycapPBT); put(12.75, 2, 2.25, accentPBT)
put(0, 3, 1.5, keycapPBT); put(1.5, 3, 13.5, keycapPBT)
put(0, 4, 13, keycapPBT); put(13, 4, 2, keycapPBT)
if has_fn:
    put(0, 5, 1, accentPBT); put(2, 5, 4, keycapPBT); put(6.5, 5, 4, keycapPBT); put(11, 5, 4, keycapPBT)
if has_nav:
    c = 15.25
    put(c, 5, 1, keycapPBT); put(c + 1, 5, 1, keycapPBT); put(c + 2, 5, 1, keycapPBT)
    put(c, 3, 1, keycapPBT); put(c + 1, 4, 1, accentPBT); put(c + 1, 3, 1, accentPBT); put(c + 2, 3, 1, keycapPBT)
    put(c, 1, 1, keycapPBT); put(c, 0, 1, keycapPBT)
if has_pad:
    c = 18.5
    for row in (2, 3, 4):
        for col in range(3):
            put(c + col, row, 1, keycapPBT)
    put(c, 1, 2, keycapPBT, merged=True); put(c + 2, 1, 1, keycapPBT)
    put(c + 3, 2, 1, accentPBT, 2); put(c + 3, 0, 1, accentPBT, 2)
