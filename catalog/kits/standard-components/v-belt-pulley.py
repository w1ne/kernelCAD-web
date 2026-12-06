from build123d import *

meta(
    name='v-belt-pulley',
    license='CC0-1.0',
    title='V-belt pulley',
    description='Illustrative CC0 double-V belt pulley with two tapered annular grooves, a continuous 14 mm shaft bore and a distinct steel bushing envelope. The two illustrative V sections have approximately 41-degree included angles. Not manufacturer-grade CAD: belt section, bushing fit, keyway, tolerances, torque and load ratings are not specified. Knobs change model size and appearance colors only.',
    tags=['v-belt pulley', 'sheave', 'belt drive', 'shaft'],
    kit='standard-components',
    category='attachment',
    origin='base',
    compat=['mechanical', 'industrial', 'workshop', 'assembly'],
    triangle_budget=420,
)

size = param('size', 'standard', choices=['compact', 'standard', 'large'], label='Model size')
steel = param('steel', '#85929a', label='Bushing appearance color')
castIron = param('castIron', '#68747a', label='Sheave appearance color')

presets({'dark': {'steel': '#3e484e', 'castIron': '#3b4246'}, 'brass': {'steel': '#646f75', 'castIron': '#69645b'}, 'weathered': {'steel': '#665b4d', 'castIron': '#4d4b46'}})

s = {'compact': 0.75, 'standard': 1, 'large': 1.25}[size]

def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(height, radius, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

def turn(points):
    return revolve(Plane.XZ * Polygon(*[(r*s, z*s) for r, z in points], align=None), axis=Axis.Z)
# Two genuine tapered grooves and a separate through-bore bushing.
emit_part('double-v-sheave', turn([(11.05, 2), (36, 2), (36, 6.5), (24, 11), (36, 15.5), (36, 24.5), (24, 29), (36, 33.5), (36, 38), (11.05, 38)]), color=castIron)
emit_part('steel-bushing-envelope', turn([(7, 0), (11, 0), (11, 40), (7, 40)]), color=steel)
