from build123d import *
from math import atan2, degrees

meta(
    name='wifi-router',
    license='CC0-1.0',
    title='Wi-Fi router',
    description='Home wireless internet router with a chamfered front, status lights, top vents and two to four tilted antennas along the back. Knobs: antennas, body, antenna, vent and light colours.',
    tags=['router', 'wifi', 'wireless', 'modem', 'network', 'internet', 'antenna', 'gadget'],
    kit='electronics',
    category='prop',
    origin='base',
    compat=['indoor', 'office', 'desk', 'living-room', 'bedroom'],
    triangle_budget=500,
)

antennas = param('antennas', '3', choices=['2', '3', '4'], label='Antennas')
body = param('body', '#1f2124', label='Body')
rod = param('rod', '#2c2e33', label='Antennas')
vent = param('vent', '#3c3f45', label='Vents')
light = param('light', '#3cf07a', label='Status lights')

presets({
    'white': { 'body': '#eeeeec', 'rod': '#e2e2df', 'vent': '#c9cacc', 'light': '#4aa8ff' },
    'gamer': { 'body': '#18181b', 'rod': '#b8232c', 'vent': '#b8232c', 'light': '#ff3b3b' },
})

# The beveled front faces -Y; the antenna hinges sit on the back edge.
n = int(antennas)
width, depth, height, bottom = 160 + n * 30, 150, 36, 8
front = -depth / 2


def block(x0, y0, z0, x1, y1, z1):
    return Pos(x0, y0, z0) * Box(x1 - x0, y1 - y0, z1 - z0,
                                  align=(Align.MIN, Align.MIN, Align.MIN))


side = Plane.YZ * Polygon((front, bottom), (depth / 2, bottom),
                          (depth / 2, bottom + height), (front + 30, bottom + height),
                          (front, bottom + height - 18), align=None)
shell = Pos(-width / 2, 0, 0) * extrude(side, amount=width)
# Recess the four top vents into the shell; the dark floors sit below its surface.
for v in range(4):
    y = front + 50 + v * 18
    shell -= block(-width * 0.35, y, bottom + height - 2,
                   width * 0.35, y + 8, bottom + height + 1)
# Three rear network sockets have openings and inset dark floors.
port_positions = {2: (-50, 0, 50), 3: (-60, -25, 45), 4: (-72, 0, 72)}[n]
for x in port_positions:
    shell -= block(x - 8, depth / 2 - 5, bottom + 7,
                   x + 8, depth / 2 + 1, bottom + 20)
emit_part('body', shell, color=body)
for i, x in enumerate(port_positions):
    emit_part(f'network-port-{i}', block(x - 8, depth / 2 - 5, bottom + 7,
                                        x + 8, depth / 2 - 4.7, bottom + 20), color=vent)
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = sx * (width / 2 - 22), sy * (depth / 2 - 22)
        emit_part(f'foot-{sx}-{sy}', block(x - 9, y - 9, 0, x + 9, y + 9, bottom + 1), color=vent)
for k in range(5):
    x = -width * 0.32 + k * width * 0.64 / 4
    lamp = Rot(X=-degrees(atan2(18, 30))) * Box(14, 9, 3)
    emit_part(f'light-{k}', Pos(x, front + 15, bottom + height - 9) * lamp, color=light)
for v in range(4):
    y = front + 50 + v * 18
    emit_part(f'vent-{v}', block(-width * 0.35, y, bottom + height - 2,
                                  width * 0.35, y + 8, bottom + height - 1.7), color=vent)
for a in range(n):
    t = a / (n - 1) - 0.5
    x = t * (width - 50)
    emit_part(f'hinge-{a}', block(x - 9, depth / 2 - 6, bottom + 8,
                                   x + 9, depth / 2 + 10, bottom + height - 4), color=rod)
    blade = loft([Rectangle(16, 10), Plane.XY.offset(170) * Rectangle(10, 7)], ruled=True)
    blade = Pos(x, depth / 2 + 3, bottom + height - 14) * Rot(Y=t * 28) * Rot(X=-6) * blade
    emit_part(f'antenna-{a}', blade, color=rod)
