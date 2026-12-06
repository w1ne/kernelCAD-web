from build123d import *

meta(
    name='timing-belt-pulley',
    license='CC0-1.0',
    title='Timing belt pulley',
    description='Timing pulley with a faceted tooth crown, paired retaining flanges, and a centered keyed shaft bore. Knobs: model size, aluminum, steel and flange hardware.',
    tags=['timing pulley', 'belt pulley', 'drive component', 'shaft'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=1380,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
aluminum = param('aluminum', '#6fabc3', label='Aluminum')
steel = param('steel', '#c8cfd2', label='Steel')
hardware = param('hardware', '#29363e', label='Flange hardware')

presets({'dark': {'aluminum': '#365461', 'steel': '#3e484e', 'hardware': '#20272b'}, 'brass': {'aluminum': '#4a8a99', 'steel': '#646f75', 'hardware': '#c0944d'}, 'weathered': {'aluminum': '#677d75', 'steel': '#665b4d', 'hardware': '#51473b'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

from math import cos, sin, pi
pitch = 2*pi/20
points = []
for i in range(20):
    center = i*pitch
    if i == 0:
        points.append((18.2*s*cos(center-pitch/2), 18.2*s*sin(center-pitch/2)))
    for angle in (center-pitch*.22, center+pitch*.22):
        points.append((20.6*s*cos(angle), 20.6*s*sin(angle)))
    if i < 19:
        points.append((18.2*s*cos(center+pitch/2), 18.2*s*sin(center+pitch/2)))
crown = extrude(Polygon(*points, align=None), amount=18*s) - cyl(20*s, 8*s, 0, 0, -s) - block(7*s, -2.1*s, 0, 3.2*s, 4.2*s, 18*s)
emit_part('toothed-aluminum-crown', crown.translate((0, 0, 4*s)), color=aluminum)
holes = [(-16, 0), (16, 0), (0, -16), (0, 16)]
def flange(z):
    shape = cyl(4*s, 24*s) - cyl(6*s, 8*s, 0, 0, -s)
    for x, y in holes:
        shape -= cyl(1.8*s, 2*s, x*s, y*s, 2.4*s)
    return shape.translate((0, 0, z*s))
emit_part('lower-retaining-flange', flange(0), color=steel)
emit_part('upper-retaining-flange', flange(22), color=steel)
for face, z in [('lower', 3), ('upper', 25)]:
    for i, (x, y) in enumerate(holes, 1):
        emit_part(f'{face}-flange-bolt-{i}', cyl(1.15*s, 1.5*s, x*s, y*s, z*s), color=hardware)
emit_part('shaft-key', block(7.4*s, -1.8*s, 4.5*s, 2.6*s, 3.6*s, 17*s), color=steel)
