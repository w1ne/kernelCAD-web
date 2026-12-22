from build123d import *

meta(
    name='game-console',
    license='CC0-1.0',
    title='Game console',
    description='Home video game console box, a modern slab with a disc slot and light bar or a retro cartridge wedge, with one or two gamepad controllers beside it. Knobs: style, controllers, console, accent, controller and button colours.',
    tags=['game console', 'video game', 'console', 'gamepad', 'controller', 'gaming', 'retro', 'tv'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'living-room', 'bedroom', 'retro'],
    triangle_budget=520,
)

style = param('style', 'modern', choices=['modern', 'retro'], label='Style')
controllers = param('controllers', '1', choices=['1', '2'], label='Controllers')
console = param('console', '#1e1f23', label='Console')
accent = param('accent', '#2f8cff', label='Accent light')
pad = param('pad', '#2b2d32', label='Controller')
buttons = param('buttons', '#cfd2d8', label='Buttons and sticks')

presets({
    'white': { 'console': '#ecebe8', 'pad': '#f2f1ee', 'buttons': '#2a2b2f', 'accent': '#4a9cff' },
    'retro': { 'console': '#bdb8ae', 'accent': '#c4342c', 'pad': '#8a857c', 'buttons': '#3a3a3e' },
})

modern = style == 'modern'
width, depth = (300, 250) if modern else (260, 210)
cx, fy = -95, -depth / 2


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


def side_prism(points, x, length):
    return Pos(x, 0, 0) * extrude(Plane.YZ * Polygon(*points, align=None), amount=length)


if modern:
    height = 72
    emit_part('console', side_prism([(fy + 10, 0), (depth / 2, 0), (depth / 2, height),
                                    (fy, height), (fy, 14)], cx - width / 2, width), color=console)
    emit_part('band', block(cx - width / 2 - 1, fy - 1, height * 0.45, cx + width / 2 + 1, depth / 2 + 1, height * 0.55), color=buttons)
    emit_part('slot', block(cx - width * 0.3, fy - 2, height - 22, cx + width * 0.2, fy + 1, height - 16), color=pad)
    emit_part('light', block(cx - width / 2 + 6, fy - 2, height - 4, cx + width / 2 - 6, fy + 20, height + 2), color=accent)
else:
    height = 80
    emit_part('console', side_prism([(fy, 0), (depth / 2, 0), (depth / 2, height),
                                    (fy + 70, height), (fy, height - 35)], cx - width / 2, width), color=console)
    emit_part('cartridge-slot', block(cx - 70, 0, height - 2, cx + 70, 60, height + 3), color=pad)
    emit_part('cartridge', block(cx - 60, 12, height + 2, cx + 60, 34, height + 70), color=accent)
    for i, x in enumerate((-60, 60)):
        emit_part(f'button-{i}', block(cx + x - 22, fy + 22, height - 22, cx + x + 22, fy + 46, height - 4), color=buttons)
    for i, x in enumerate((-50, 50)):
        emit_part(f'port-{i}', block(cx + x - 20, fy - 2, 14, cx + x + 20, fy + 1, 32), color=pad)

# Individually named sticks, d-pad and face buttons follow the rotated pad.
half = [(0, 38), (52, 38), (70, 30), (80, 8), (82, -30), (70, -56),
        (52, -60), (40, -46), (32, -20), (0, -18)]
outline = half + [(-x, y) for x, y in reversed(half[1:-1])]


def controller(px, py, yaw, index):
    place = Pos(px, py, 0) * Rot(Z=yaw)
    emit_part(f'pad-{index}', place * extrude(Polygon(*outline, align=None), amount=26, dir=(0, 0, 1)), color=pad)
    for k, sx in enumerate((-1, 1)):
        stick = Pos(sx * 24, -8, 25) * extrude(RegularPolygon(10, 6), amount=10)
        emit_part(f'stick-{index}-{k}', place * stick, color=buttons)
    dpad = block(-60, 6, 25, -40, 12, 30) + block(-53, -1, 25, -47, 19, 30)
    emit_part(f'dpad-{index}', place * dpad, color=buttons)
    for k, (x, y) in enumerate(((50, 18), (50, 0), (41, 9), (59, 9))):
        emit_part(f'btn-{index}-{k}', place * block(x - 3.5, y - 3.5, 25, x + 3.5, y + 3.5, 31), color=accent)


controller(cx + width / 2 + 95, fy + 20, 20, 0)
if controllers == '2':
    controller(cx + 40, fy - 95, -8, 1)
