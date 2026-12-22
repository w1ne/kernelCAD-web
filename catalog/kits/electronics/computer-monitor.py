from build123d import *
from math import hypot

meta(
    name='computer-monitor',
    license='CC0-1.0',
    title='Computer monitor',
    description='Flat-screen desktop computer monitor with a thin bezel, power light, rear housing and a neck on a pedestal foot. Knobs: screen size, aspect, frame, screen, stand and light colours.',
    tags=['monitor', 'computer monitor', 'display', 'screen', 'computer', 'pc', 'office', 'desk'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'office', 'desk', 'bedroom', 'study'],
    triangle_budget=90,
)

sizeIn = param('sizeIn', '24', choices=['22', '24', '27', '32'], label='Screen (in)')
aspect = param('aspect', '16:9', choices=['16:9', '21:9'], label='Aspect')
frame = param('frame', '#232427', label='Frame')
screen = param('screen', '#2b5a86', label='Screen')
stand = param('stand', '#3a3c40', label='Stand')
light = param('light', '#5fd4ff', label='Power light')

presets({
    'white': { 'frame': '#e6e6e3', 'stand': '#cfd0cc', 'light': '#5fd38a' },
    'gamer': { 'frame': '#141416', 'stand': '#b8232c', 'light': '#ff3b3b', 'screen': '#3a2a6a' },
    'off': { 'screen': '#15181c' },
})

# Screen and pedestal dimensions in millimetres. The screen faces -Y.
diagonal = float(sizeIn) * 25.4
ratio = 21 if aspect == '21:9' else 16
sw = diagonal * ratio / hypot(ratio, 9)
sh = diagonal * 9 / hypot(ratio, 9)
width, height, bottom = sw + 20, sh + 34, 120


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


foot_width = 100 + sw * 0.06
foot_outline = Polygon((-foot_width, -75), (foot_width, -75),
                       (foot_width * 0.65, 115), (-foot_width * 0.65, 115), align=None)
emit_part('foot', extrude(foot_outline, amount=14), color=stand)
emit_part('neck', block(-38, 30, 10, 38, 56, bottom + sh * 0.55), color=stand)
emit_part('housing', block(-width * 0.3, 8, bottom + height * 0.2,
                           width * 0.3, 40, bottom + height * 0.8), color=frame)
emit_part('panel', block(-width / 2, -12, bottom, width / 2, 10, bottom + height), color=frame)
emit_part('screen', block(-sw / 2, -16, bottom + 24, sw / 2, -11, bottom + 24 + sh), color=screen)
emit_part('light', block(width / 2 - 40, -15, bottom + 8, width / 2 - 26, -11, bottom + 14), color=light)
